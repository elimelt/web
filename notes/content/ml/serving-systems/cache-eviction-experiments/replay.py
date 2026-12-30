"""Replay a trace through a cache of fixed size under any eviction rule.

A rule gives every block a score when the block is used. When the cache is
full, the block with the lowest score goes. A request's blocks are scored from
its last to its first, so on a tie the end of a prompt goes before its
beginning. A hit is the leading run of a prompt's blocks that are present.
"""
import json, math, os, pickle, sys
import numpy as np
from numba import njit

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "../prefix-caching-experiments"))
from traces import TRACES, load, path  # noqa: E402

KIB_PER_TOKEN = 128  # Llama-3-8B, BF16, as in the prefix caching note
NEVER = 1 << 60
GIVEN, LFU, LFU_KEPT, PROTECT, FIFO, HELD, FADE = range(7)


def blocks_in(gib, size):
    return gib * 2 ** 20 // (KIB_PER_TOKEN * size)


def get(name):
    """The trace, with each request's kind and turn number where it records them."""
    keep = os.environ.get("TRACE_PICKLES")
    p = keep and os.path.join(keep, name + ".pkl")
    if p and os.path.exists(p):
        with open(p, "rb") as f:
            return pickle.load(f)
    tr = load(name)
    with open(path(name)) as f:
        rows = [json.loads(line) for line in f]
    kind = [r.get("type", "") for r in rows]
    tr["types"] = sorted(set(kind))
    tr["type"] = np.array([tr["types"].index(k) for k in kind])
    tr["turn"] = np.array([r.get("turn", 0) for r in rows])
    if p:
        os.makedirs(keep, exist_ok=True)
        with open(p, "wb") as f:
            pickle.dump(tr, f, 4)
    return tr


@njit(cache=True)
def next_use(blocks, start, distinct):
    """For each block access, the next request that has the block."""
    nx = np.full(len(blocks), NEVER, np.int64)
    last = np.full(distinct, NEVER, np.int64)
    for r in range(len(start) - 2, -1, -1):
        for i in range(start[r], start[r + 1]):
            nx[i] = last[blocks[i]]
        for i in range(start[r], start[r + 1]):
            last[blocks[i]] = r
    return nx


@njit(cache=True)
def push(hs, hb, n, s, b):
    i = n
    while i > 0:
        p = (i - 1) >> 1
        if hs[p] <= s:
            break
        hs[i] = hs[p]
        hb[i] = hb[p]
        i = p
    hs[i] = s
    hb[i] = b
    return n + 1


@njit(cache=True)
def pop(hs, hb, n):
    s, b = hs[0], hb[0]
    n -= 1
    x, y, i = hs[n], hb[n], 0
    while True:
        c = 2 * i + 1
        if c >= n:
            break
        if c + 1 < n and hs[c + 1] < hs[c]:
            c += 1
        if hs[c] >= x:
            break
        hs[i] = hs[c]
        hb[i] = hb[c]
        i = c
    hs[i] = x
    hb[i] = y
    return s, b, n


@njit(cache=True)
def replay(blocks, start, inp, size, distinct, cap, rule, given, watch, half=0.0):
    """Blocks reused by each request, when each access's stay ended by eviction
    (request number, NEVER if it didn't), and how often each
    block had been used in its stay after request `watch` (0 if not present).
    FADE takes the time of each access as `given` and halves a count every `half` seconds."""
    n = len(blocks)
    score = np.full(distinct, np.nan)
    present = np.zeros(distinct, np.uint8)
    uses = np.zeros(distinct, np.int64)
    heat = np.zeros(distinct)  # log2 of the faded count, as if faded since time 0
    where = np.full(distinct, -1, np.int64)
    gone = np.full(n, NEVER, np.int64)
    snap = np.zeros(distinct, np.int64)
    hs, hb, hn, live = np.empty(n + 1), np.empty(n + 1, np.int64), 0, 0
    clock = 0
    out = np.zeros(len(start) - 1, np.int64)
    for r in range(len(start) - 1):
        a, b = start[r], start[r + 1]
        k = 0
        while a + k < b and present[blocks[a + k]]:
            k += 1
        out[r] = min(k, (inp[r] - 1) // size)
        for i in range(b - 1, a - 1, -1):
            x = blocks[i]
            clock += 1
            new = not present[x]
            if new:
                present[x] = 1
                live += 1
                if rule != LFU_KEPT:
                    uses[x] = 0
            uses[x] += 1
            where[x] = i
            if rule == GIVEN:
                s = given[i]
            elif rule == HELD:  # a later, lower score doesn't take back an earlier one
                s = given[i] if new else max(score[x], given[i])
            elif rule == LFU or rule == LFU_KEPT:
                s = uses[x] * 1e12 + clock
            elif rule == PROTECT:  # SGLang's slru: its default of two counts the first use
                s = (1e14 if uses[x] >= 2 else 0.0) + clock
            elif rule == FADE:
                now = given[i] / half
                heat[x] = now if new else now + math.log2(1 + 2 ** (heat[x] - now))
                s = heat[x] + clock * 1e-9
            else:
                s = float(clock) if new else score[x]
            if new or s != score[x]:
                score[x] = s
                hn = push(hs, hb, hn, s, x)
        while live > cap:
            s, x, hn = pop(hs, hb, hn)
            if present[x] and score[x] == s:
                present[x] = 0
                live -= 1
                gone[where[x]] = r
        if r == watch:
            snap[:] = present * uses
    return out, gone, snap


class Trace:
    """One trace with what the rules need, and the share reused in its second half."""

    def __init__(self, name):
        tr = self.tr = get(name)
        self.name, self.size, self.t, self.inp = name, tr["size"], tr["t"], tr["inp"]
        self.b, self.st, self.distinct = tr["blocks"], tr["start"], tr["distinct"]
        self.req = np.repeat(np.arange(len(self.st) - 1), np.diff(self.st))
        self.off = np.arange(len(self.b)) - self.st[self.req]
        self.nx = next_use(self.b, self.st, self.distinct)
        self.warm = self.t >= self.t[-1] / 2
        self.tokens = self.inp[self.warm].sum()
        self.first_warm = int(np.argmax(self.warm))
        # Later requests are higher; inside a request the beginning is higher.
        self.clock = self.req * 8192.0 - np.minimum(self.off, 8191)
        assert self.off.max() < 8191
        self.back = self.nx < NEVER
        now = self.t[self.req]
        self.gap = np.where(self.back, self.t[np.minimum(self.nx, len(self.t) - 1)] - now, np.inf)
        self.best = np.where(self.back, -self.nx * 8192.0 - self.off, -1e18 + self.clock)

    def run(self, gib, rule=GIVEN, given=None, watch=-1, half=0.0):
        given = self.t[self.req] if rule == FADE else self.clock if given is None else given
        return replay(self.b, self.st, self.inp, self.size, self.distinct, blocks_in(gib, self.size), rule, given.astype(np.float64), watch, half)

    def share(self, gib, rule=GIVEN, given=None, half=0.0):
        return float(self.run(gib, rule, given, half=half)[0][self.warm].sum() * self.size / self.tokens)

    def continued(self):
        """Per request: does a later request name it as its parent, and how many seconds later?"""
        index = {c: i for i, c in enumerate(self.tr["chat"])}
        gap = np.full(len(self.t), np.inf)
        for r, p in enumerate(self.tr["parent"]):
            j = index.get(p, -1) if p >= 0 else -1
            if j >= 0:
                gap[j] = min(gap[j], self.t[r] - self.t[j])
        return gap
