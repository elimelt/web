"""Replay a trace of prompts through several servers, each with a cache of its own.

A server reads prompts one at a time, in the order they were sent to it, at a
fixed number of tokens a second. Cached tokens cost nothing. Its cache holds
`cap` blocks and drops the least recently used, the end of a prompt first.
Written for speed (numba); routing.py is the plain version, and the tests
check that the two agree request by request.
"""
import os
import sys

import numpy as np
from numba import njit

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(HERE, "..", "prefix-caching-experiments"))
from traces import load  # noqa: E402

TURNS, HOME, PRICE, FOLLOW = range(4)


def trace(name, seed=1):
    """The published times are multiples of 3 s, so ten prompts seem to arrive
    at once. They are spread at random over their 3 s here, in the same order."""
    tr = load(name)
    t = tr["t"].astype(np.float64)
    if seed is not None:
        slot = np.round(t / 3)
        t = 3 * slot + 3 * np.random.default_rng(seed).random(len(t))
        t = t[np.lexsort((t, slot))]
    return dict(tr, inp=tr["inp"].astype(np.float64), t=t)


@njit(cache=True)
def _match(last, blocks, a, b):
    k = 0
    while a + k < b and last[blocks[a + k]] >= 0:
        k += 1
    return k


@njit(cache=True)
def _store(last, queue, ends, live, blocks, a, b, cap):
    """Touch blocks a..b, the last one first, then evict from the old end."""
    for i in range(b - 1, a - 1, -1):
        x = blocks[i]
        if last[x] < 0:
            live += 1
        last[x] = i
        queue[ends[1]] = i
        ends[1] += 1
    while live > cap:
        i = queue[ends[0]]
        ends[0] += 1
        if last[blocks[i]] == i:
            last[blocks[i]] = -1
            live -= 1
    return live


@njit(cache=True)
def replay(blocks, start, inp, t, size, distinct, n, cap, rule, price, depth, rate, queue_every, cache_every, add_own, pairs):
    """rule TURNS: round robin. HOME: hash of the name of block `depth`.
    PRICE: most matched blocks minus price * queued blocks (inf: queue only).
    FOLLOW: longest match if at least `depth` blocks, else the shorter queue of
    the two servers in pairs[r].
    queue_every, cache_every: seconds between reports of each (0: always known).
    add_own: the router adds what it has sent since the last report of a queue."""
    m = len(start) - 1
    last = np.full((n, distinct), -1, np.int64)
    queue = np.empty((n, len(blocks)), np.int64)
    ends = np.zeros((n, 2), np.int64)
    live = np.zeros(n, np.int64)
    lagged = cache_every > 0
    last2 = np.full((n if lagged else 0, distinct), -1, np.int64)
    queue2 = np.empty((n if lagged else 0, len(blocks)), np.int64)
    ends2 = np.zeros((n, 2), np.int64)
    live2 = np.zeros(n, np.int64)
    seen = known = 0
    free = np.zeros(n)
    free_old, own = np.zeros(n), np.zeros(n)
    reported = 0.0
    hit, wait, where, best = np.zeros(m), np.zeros(m), np.zeros(m, np.int64), np.zeros(m)
    for r in range(m):
        a, b, now = start[r], start[r + 1], t[r]
        top = (inp[r] - 1) // size  # the last token always runs
        while lagged and t[seen] <= now // cache_every * cache_every and seen < r:
            s = where[seen]
            live2[s] = _store(last2[s], queue2[s], ends2[s], live2[s], blocks, start[seen], start[seen + 1], cap)
            seen += 1
        report = now if queue_every == 0 else now // queue_every * queue_every
        if report > reported:
            own[:] = 0
            reported = report
        while known < r and t[known] <= report:
            free_old[where[known]] = best[known]  # when that server was due to be free, once `known` was sent
            known += 1
        if rule == TURNS:
            to = r % n
        elif rule == HOME:
            x = blocks[min(b, a + depth) - 1] if b > a else r
            to = ((x * 2654435761 + 12345) % 4294967296) * n // 4294967296
        else:
            to, v1, v2 = 0, -np.inf, np.inf
            for s in range(n):
                k = min(_match((last2 if lagged else last)[s], blocks, a, b), top)
                q = max(0.0, free_old[s] - report) * rate / size + own[s]
                if rule == FOLLOW:
                    v = float(k) if k >= depth else -1 - q if s == pairs[r, 0] or s == pairs[r, 1] else -np.inf
                else:
                    v = -q if price == np.inf else k - price * q
                if v > v1 or (v == v1 and free_old[s] < v2):  # of equals, the one idle longest
                    to, v1, v2 = s, v, free_old[s]
        hit[r] = min(_match(last[to], blocks, a, b), top) * size
        free[to] = max(now, free[to]) + (inp[r] - hit[r]) / rate
        wait[r] = free[to] - now
        where[r], best[r] = to, free[to]
        if add_own and queue_every > 0:
            own[to] += (inp[r] - hit[r]) / size
        live[to] = _store(last[to], queue[to], ends[to], live[to], blocks, a, b, cap)
    held = np.zeros(distinct, np.int64)
    for s in range(n):
        held += last[s] >= 0
    return hit, wait, where, held, live


def run(tr, n=8, cap=5000, rule=PRICE, price=1.0, depth=2, rate=5000.0, queue_every=0.0, cache_every=0.0, add_own=False):
    pairs = np.random.default_rng(2).random((len(tr["inp"]), n)).argsort(1)[:, :2]
    hit, wait, where, held, live = replay(tr["blocks"], tr["start"], tr["inp"], tr["t"], tr["size"], tr["distinct"],
                                    n, cap, rule, price, depth, rate, queue_every, cache_every, add_own, pairs)
    work = np.bincount(where, tr["inp"] - hit, n)
    return dict(hit=hit, wait=wait, where=where, work=work, reuse=hit.sum() / tr["inp"].sum(), busiest=work.max() / work.mean(),
                sent=np.bincount(where, minlength=n), kept=int((held > 0).sum()), cache=live, copies=held.sum() / max(1, (held > 0).sum()),
                mean=wait.mean(), p50=np.median(wait), p99=np.percentile(wait, 99))


RULES = {
    "longest match": dict(rule=PRICE, price=0.0),
    "in turn": dict(rule=TURNS),
    "home after 2 blocks": dict(rule=HOME, depth=2),
    "shortest queue": dict(rule=PRICE, price=np.inf),
    "match - 0.3 queue": dict(rule=PRICE, price=0.3),
    "follow a match of 2 blocks": dict(rule=FOLLOW, depth=2),
}


def pooled(tr, cap=40_000):
    """One server with all the memory: the most a rule can hope to reuse."""
    return run(tr, n=1, cap=cap, rule=TURNS)


def faster(tr, factor):
    """The same prompts, arriving `factor` times as fast."""
    return dict(tr, t=tr["t"] / factor)


def load_of(tr, n=8, rate=5000.0):
    """Tokens sent, as a share of what the servers could read without reuse."""
    return tr["inp"].sum() / tr["t"][-1] / n / rate
