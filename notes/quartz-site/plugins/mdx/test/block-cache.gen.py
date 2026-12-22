"""Reference replay for the BlockCache figure: an independent Python
implementation of the four eviction policies on the recorded trace and on
random traces, and an exhaustive search over every sequence of eviction
choices for the minimum number of misses on small random traces.
Writes block-cache.fixture.json.

Usage: python3 -I block-cache.gen.py   (from this directory)
"""
import json, random
from functools import lru_cache
from pathlib import Path

D = 0.1
here = Path(__file__).parent
recorded = json.loads((here / "../../../../content/ml/serving-systems/inf-llm-block-cache/trace.json").read_text())


def simulate(steps, cap, policy):
    res = {}  # block -> [loaded_at, last_used, score]
    loads = misses = 0
    per_step = []
    for t, st in enumerate(steps):
        need = st["blocks"]
        m = 0
        for b in need:
            if b in res:
                res[b][1] = t
                continue
            m += 1
            if len(res) >= cap:
                cand = [x for x in res if x not in need]
                if policy == "infllm":
                    v = min(cand, key=lambda x: (res[x][2], res[x][1], res[x][0]))
                elif policy == "lru":
                    v = min(cand, key=lambda x: (res[x][1], res[x][0]))
                elif policy == "fifo":
                    v = min(cand, key=lambda x: res[x][0])
                else:
                    def nxt(x):
                        for u in range(t + 1, len(steps)):
                            if x in steps[u]["blocks"]:
                                return u
                        return float("inf")
                    v = min(cand, key=lambda x: (-nxt(x), x))
                del res[v]
            res[b] = [loads, t, 0.0]
            loads += 1
        for b in res:
            a = st["attn"][need.index(b)] if b in need else 0.0
            res[b][2] = D * res[b][2] + a
        misses += m
        per_step.append(m)
    return misses, per_step


def optimum(steps, cap):
    """Minimum misses over every choice of victims (pinning each step's blocks)."""
    n = len(steps)

    @lru_cache(maxsize=None)
    def go(t, cache):
        if t == n:
            return 0
        need = steps[t]["blocks"]
        best = None

        def place(cache, rest, cost):
            nonlocal best
            if not rest:
                v = cost + go(t + 1, cache)
                best = v if best is None else min(best, v)
                return
            b = rest[0]
            if b in cache:
                place(cache, rest[1:], cost)
            elif len(cache) < cap:
                place(cache | {b}, rest[1:], cost + 1)
            else:
                for v in cache - set(need):
                    place((cache - {v}) | {b}, rest[1:], cost + 1)

        place(cache, tuple(need), 0)
        return best

    return go(0, frozenset())


rng = random.Random(8)
cases = []
for c in range(80):
    nb = rng.randint(4, 7)
    k = rng.randint(1, 2)
    cap = rng.randint(k + 1, k + 2)
    steps = []
    for t in range(rng.randint(6, 12)):
        bl = sorted(rng.sample(range(nb), k))
        w = [rng.random() + 0.05 for _ in bl]
        steps.append({"blocks": bl, "attn": [x / sum(w) for x in w]})
    entry = {"cap": cap, "steps": steps, "opt": optimum(steps, cap)}
    for p in ["infllm", "lru", "fifo", "belady"]:
        entry[p] = simulate(steps, cap, p)[0]
    cases.append(entry)
rec = {}
for cap in [4, 5, 6, 7, 8]:
    rec[cap] = {p: simulate(recorded["steps"], cap, p) for p in ["infllm", "lru", "fifo", "belady"]}
json.dump({"random": cases, "recorded": rec}, open(here / "block-cache.fixture.json", "w"))
for cap, r in rec.items():
    print(cap, {p: v[0] for p, v in r.items()})
print("belady == opt on all random cases:", all(c["belady"] == c["opt"] for c in cases))
