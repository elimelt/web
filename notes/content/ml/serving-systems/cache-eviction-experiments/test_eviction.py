"""Check the replay and the printed cache against independent references.

  python3 test_eviction.py

(1) LRU by replay equals LRU by stack distance, on a whole trace. (2) The best
possible rule equals an exhaustive search on small made-up traces. (3) The
cache the note prints reuses exactly what the replay does, rule by rule, on
random prompts. (4) Fading counts equal a cache that keeps every use's time.
"""
import itertools, os, sys
from functools import lru_cache
import numpy as np
from replay import FADE, GIVEN, HELD, LFU, Trace, blocks_in, next_use, replay
from evicting_cache import EvictingCache, asked, counted, recent
from measure_traces import hit_blocks, lru_distances


def small(rng, requests=9, names=3, depth=3):
    """Random prompts over a tiny vocabulary, as chained blocks."""
    ids, flat, start, prompts = {}, [], [0], []
    for _ in range(requests):
        words = rng.integers(0, names, rng.integers(1, depth + 1)).tolist()
        prompts.append(words)
        for i in range(len(words)):
            flat.append(ids.setdefault(tuple(words[: i + 1]), len(ids)))
        start.append(len(flat))
    return prompts, np.array(flat), np.array(start), len(ids)


def clock(flat, start):
    req = np.repeat(np.arange(len(start) - 1), np.diff(start))
    off = np.arange(len(flat)) - start[req]
    return req, off, req * 8192.0 - off


def exhaustive(flat, start, cap):
    """Most blocks reused by any choice of what to keep after each request."""

    @lru_cache(None)
    def go(r, cache):
        if r == len(start) - 1:
            return 0
        mine = flat[start[r]:start[r + 1]].tolist()
        hit = 0
        while hit < len(mine) and mine[hit] in cache:
            hit += 1
        full = cache | set(mine)
        keep = [frozenset(k) for k in itertools.combinations(sorted(full), min(cap, len(full)))]
        return hit + max(go(r + 1, k) for k in keep)

    return go(0, frozenset())


def check_best():
    rng, improved = np.random.default_rng(0), 0
    for _ in range(300):
        _, flat, start, n = small(rng)
        cap, req, off, lru = int(rng.integers(2, 5)), *clock(flat, start)
        nx = next_use(flat, start, n)
        score = np.where(nx < 1 << 60, -nx * 8192.0 - off, -1e18 + lru)
        inp = np.diff(start) + 1  # one token beyond the full blocks, so every block may be a hit
        a = replay(flat, start, inp, 1, n, cap, GIVEN, score, -1)[0].sum()
        b = replay(flat, start, inp, 1, n, cap, GIVEN, lru, -1)[0].sum()
        assert a == exhaustive(flat, start, cap)
        improved += a > b
    print(f"best possible = exhaustive search on 300 small traces; better than LRU on {improved}")


def check_listing():
    """Prompts are blocks of two tokens; the model only has to return something per token."""
    model = lambda tokens, past: (None, [0] * len(tokens))
    rng = np.random.default_rng(1)
    for name, score, rule in (("recent", recent, GIVEN), ("counted", counted, LFU), ("asked", asked, HELD)):
        total = 0
        for _ in range(60):
            prompts, flat, start, n = small(rng, 60, 3, 5)
            cap, req, off, lru = int(rng.integers(3, 12)), *clock(flat, start)
            hint = rng.random(60) < 0.5
            given = (req * 200 + 300 * hint[req]) * 8192.0 - off if name == "asked" else lru
            want = replay(flat, start, np.diff(start) * 2 + 1, 2, n, cap, rule, given, -1)[0]
            cache = EvictingCache(2, cap, score)
            got = [cache.prefill(model, [t for w in p for t in (w, w)] + [9], i * 200, 300 * int(hint[i]))[1] // 2 for i, p in enumerate(prompts)]
            assert got == want.tolist(), (name, got, want)
            total += sum(got)
        print(f"listing, {name}: 60 traces, {total} blocks reused, same as the replay")


def check_fade():
    """Adds up 0.5 ** (age / half) over the uses of a block since it came in."""
    rng, half, total = np.random.default_rng(2), 7.0, 0
    for _ in range(200):
        _, flat, start, n = small(rng, 60, 3, 5)
        cap, req = int(rng.integers(3, 12)), clock(flat, start)[0]
        t = np.cumsum(rng.exponential(3, 60))
        cache, clk, got = {}, 0, []
        for r in range(60):
            mine = flat[start[r]:start[r + 1]].tolist()
            got.append(next((i for i, x in enumerate(mine) if x not in cache), len(mine)))
            for x in reversed(mine):
                clk += 1
                cache[x] = (cache.get(x, ([],))[0] + [t[r]], clk)
            weight = lambda x: (round(sum(0.5 ** ((t[r] - u) / half) for u in cache[x][0]), 9), cache[x][1])
            while len(cache) > cap:
                del cache[min(cache, key=weight)]
        want = replay(flat, start, np.diff(start) + 1, 1, n, cap, FADE, t[req], -1, half)[0]
        assert got == want.tolist()
        total += sum(got)
    print(f"fading counts: 200 traces, {total} blocks reused, same as adding up every use")


def check_lru():
    t = Trace("bailian-chat")
    dist = lru_distances(t.b, t.st, t.distinct)
    for gib in (64, 512):
        a, b = t.run(gib)[0], hit_blocks(dist, t.st, t.inp, t.size, blocks_in(gib, t.size))
        # The replay makes room after a request and the distance counts before it, so they are the same cache.
        assert np.array_equal(a, b), (gib, np.abs(a - b).max())
    print("LRU by replay = LRU by stack distance on the chat trace")


if __name__ == "__main__":
    check_best()
    check_listing()
    check_fade()
    if "quick" not in sys.argv:
        check_lru()
