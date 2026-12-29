"""Where to save the states of a hybrid model: seven public traces, counts only.

    python replay.py [trace ...]     default: the four with 16-token blocks and the
                                     three Mooncake ones; writes results.json

A request reuses the longest stored beginning at which every kind of layer can
start. One cache takes a whole trace. Reuse is counted over the second half, after
the first half has filled the cache. At least one token of each prompt runs.
Traces come from ../prefix-caching-experiments/traces.py, which chains the block
names; set TRACE_DIR to where the files are, or they are downloaded.
"""
import json, os, sys
import numpy as np
from numba import njit

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "prefix-caching-experiments"))
from traces import load  # noqa: E402

KIB_PER_TOKEN = 32  # Qwen3.5-9B, state_size.py
STATE_TOKENS = 1572  # one state of Qwen3.5-9B, in tokens of its K,V


@njit(cache=True)
def unlimited(blocks, start, inp, size, distinct, end, branch, every, grid):
    """Nothing is ever dropped. States sit after whole blocks, at multiples of `grid` blocks.

    end: save at the last boundary a repeat of this prompt could use.
    branch: save where the prompt leaves what is stored, if the state there is missing.
    every: save each `every` blocks (0: don't).
    """
    kv, st, used = np.zeros(distinct, np.uint8), np.zeros(distinct, np.uint8), np.zeros(distinct, np.uint8)
    n = len(start) - 1
    full, hit, saved = np.zeros(n, np.int64), np.zeros(n, np.int64), np.zeros(n, np.int64)
    for r in range(n):
        a, b = start[r], start[r + 1]
        top = min(b - a, (inp[r] - 1) // size)
        k = 0
        while k < top and kv[blocks[a + k]]:
            k += 1
        h = k // grid * grid
        full[r] = k
        while h and not st[blocks[a + h - 1]]:
            h -= grid
        hit[r] = h
        if h:
            used[blocks[a + h - 1]] = 1
        # The run from h passes every later boundary and may save there.
        kg, tg = k // grid * grid, top // grid * grid
        if branch and kg > h:
            st[blocks[a + kg - 1]] = 1
            saved[r] += 1
        if end and tg > h and not st[blocks[a + tg - 1]]:
            st[blocks[a + tg - 1]] = 1
            saved[r] += 1
        if every:
            for j in range((h // every + 1) * every, tg + 1, every):
                if not st[blocks[a + j - 1]]:
                    st[blocks[a + j - 1]] = 1
                    saved[r] += 1
        for i in range(a, b):
            kv[blocks[i]] = 1
    return full, hit, saved, used.sum()


@njit(cache=True)
def tails(blocks, start, inp, size, distinct, end, branch, window):
    """A sliding-window layer instead of a recurrent one: a save keeps the last `window` blocks before it."""
    kv, tl = np.zeros(distinct, np.uint8), np.zeros(distinct, np.uint8)
    n = len(start) - 1
    hit = np.zeros(n, np.int64)
    for r in range(n):
        a, b = start[r], start[r + 1]
        top = min(b - a, (inp[r] - 1) // size)
        k = 0
        while k < top and kv[blocks[a + k]]:
            k += 1
        row, h = 0, -1
        for i in range(k - 1, -1, -1):
            row = row + 1 if tl[blocks[a + i]] else 0
            if row == window:
                h = i + row
                break
        h = row if h < 0 else h
        hit[r] = h
        # Every block up to `top` passes through the window, found or computed again.
        if branch and k > h:
            for i in range(max(0, k - window), k):
                tl[blocks[a + i]] = 1
        if end and top > h:
            for i in range(max(0, top - window), top):
                tl[blocks[a + i]] = 1
        for i in range(a, b):
            kv[blocks[i]] = 1
    return hit


@njit(cache=True)
def shared_lru(blocks, start, inp, size, distinct, end, branch, every, capacity, state_cost, need_state):
    """K,V blocks and states compete for `capacity` tokens; the least recently used goes first.

    Item x < distinct is a block's K,V, x + distinct the state after it. Within a
    request, items are touched from the end of the prompt to its beginning, so the
    end goes first. need_state=False is the attention-only model.
    """
    N = 2 * distinct
    prev, nxt = np.full(N + 1, -1, np.int64), np.full(N + 1, -1, np.int64)
    prev[N] = nxt[N] = N  # nxt[N]: oldest, prev[N]: newest
    n = len(start) - 1
    hit = np.zeros(n, np.int64)
    room = capacity
    state_use = 0.0

    def cost(x):
        return size if x < distinct else state_cost

    states_in = 0
    for r in range(n):
        a, b = start[r], start[r + 1]
        top = min(b - a, (inp[r] - 1) // size)
        k = 0
        while k < top and prev[blocks[a + k]] >= 0:
            k += 1
        h = k
        if need_state:
            while h and prev[blocks[a + h - 1] + distinct] < 0:
                h -= 1
        hit[r] = h
        for j in range(b - a, 0, -1):
            x = blocks[a + j - 1]
            want = need_state and ((j == h) or (branch and j == k and k > h) or (end and j == top and top > h) or (every > 0 and j > h and j <= top and j % every == 0))
            for y in ((x + distinct, x) if want else (x, x)):
                if prev[y] >= 0:
                    prev[nxt[y]] = prev[y]
                    nxt[prev[y]] = nxt[y]
                else:
                    room -= cost(y)
                    states_in += y >= distinct
                last = prev[N]
                nxt[last] = y
                prev[y] = last
                nxt[y] = N
                prev[N] = y
        while room < 0:
            y = nxt[N]
            nxt[N] = nxt[y]
            prev[nxt[y]] = N
            prev[y] = nxt[y] = -1
            room += cost(y)
            states_in -= y >= distinct
        state_use += states_in * state_cost / capacity
    return hit, state_use / n


RULES = [("end", 1, 0, 0), ("branch", 0, 1, 0), ("both", 1, 1, 0), ("every 2048", 0, 0, 2048), ("every 512", 0, 0, 512)]
GIB = [16, 64, 256, 1024]


def measure(name):
    tr = load(name)
    size, B, S, I, D = tr["size"], tr["blocks"], tr["start"], tr["inp"], tr["distinct"]
    half = tr["t"] >= tr["t"][-1] / 2
    tokens = I[half].sum()
    share = lambda h: round(float(h[half].sum() * size / tokens), 4)
    out = dict(requests=len(I), mean_prompt=round(float(I.mean())), block_tokens=size)
    full = unlimited(B, S, I, size, D, 1, 1, 0, 1)[0]
    out["ceiling"] = share(full)
    of = lambda h: round(float(h[half].sum() / full[half].sum()), 4)
    out["unlimited"] = {}
    grids = [("", 1)] + ([(", 528-token blocks", 33)] if size == 16 else [])
    for tag, grid in grids:
        for lab, e, j, ev in RULES:
            if ev and grid > 1:
                continue
            _, h, s, u = unlimited(B, S, I, size, D, e, j, ev // size, grid)
            out["unlimited"][lab + tag] = dict(of_ceiling=of(h), saves_per_request=round(float(s.mean()), 4), ever_used=round(float(u / s.sum()), 4))
    out["sliding_window"] = {f"{w}, {lab}": of(tails(B, S, I, size, D, e, j, -(-(w - 1) // size)))
                             for w in (1024, 4096) for lab, e, j, _ in RULES[:3]}
    if size == 16:
        out["shared_memory_gib"] = {}
        for g in GIB:
            cap = g * 2**20 // KIB_PER_TOKEN
            row = {"attention only": share(shared_lru(B, S, I, size, D, 0, 0, 0, cap, STATE_TOKENS, False)[0])}
            for lab, e, j, ev in RULES:
                h, u = shared_lru(B, S, I, size, D, e, j, ev // size, cap, STATE_TOKENS, True)
                row[lab] = [share(h), round(float(u), 3)]
            out["shared_memory_gib"][g] = row
    return out


if __name__ == "__main__":
    names = sys.argv[1:] or ["bailian-chat", "bailian-api", "bailian-thinking", "bailian-coder", "mooncake-conversation", "mooncake-toolagent", "mooncake-synthetic"]
    path = os.path.join(HERE, "results.json")
    results = json.load(open(path)) if os.path.exists(path) else {}
    for name in names:
        results[name] = measure(name)
        print(name, json.dumps(results[name], indent=1), flush=True)
        with open(path, "w") as f:
            json.dump(results, f, indent=1)
