"""python3 -I freeze_test.py (from this directory): prints ok or fails."""

import json
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from freeze import aftermath, arrivals_of, recorded, waits  # noqa: E402


def ticking(arrivals, work, freeze_at, freeze):
    """The same queue, one tick at a time (whole numbers only): when does each finish?"""
    queue, done, t, i = [], {}, 0, 0
    while len(done) < len(work):
        while i < len(arrivals) and arrivals[i] == t:
            queue.append([i, work[i]])
            i += 1
        if queue and not freeze_at <= t < freeze_at + freeze:
            queue[0][1] -= 1
            if queue[0][1] == 0:
                done[queue.pop(0)[0]] = t + 1
        t += 1
    return [done[k] for k in range(len(work))]


rng = random.Random(4)
checked = 0
for _ in range(4000):
    n = rng.randint(1, 60)
    a = sorted(rng.randint(0, 150) for _ in range(n))
    w = [rng.randint(1, 5) for _ in range(n)]
    at, freeze = rng.randint(0, 150), rng.randint(1, 25)
    calm, frozen = ticking(a, w, 0, 0), ticking(a, w, at, freeze)
    assert [x + s + t for x, s, t in zip(waits(a, w, 0, 0), w, a)] == calm
    got = waits(a, w, at, freeze)
    for k in range(n):
        if a[k] >= at:  # requests already in line when it froze are not in waits()
            assert a[k] + got[k] + w[k] == frozen[k], (a, w, at, freeze, k)
    after = aftermath(a, w, at, freeze)
    if after:
        late = [k for k in range(n) if frozen[k] > calm[k]]
        assert after[1] == len(late), (after, len(late))
        checked += 1
        assert all(frozen[k] == calm[k] for k in range(n) if a[k] >= at + after[0])
assert checked > 1000

with open(os.path.join(HERE, "results.json")) as f:
    res = json.load(f)
for dist, runs in res["sweep"].items():
    for r in runs:
        a, w = recorded(dist, r["rho"], r["run"])
        assert sum(t >= 2000 for t in a) == r["n"]
        assert abs(sum(w) / len(w) - r["s_drawn_ms"]) < 1e-3
for o in res["overload"]:
    a = arrivals_of(o["seed"], [(500, 3), (1200, 4), (500, 8)])
    for b in o["bins"]:
        assert sum(b["t"] * 1000 <= t < b["t"] * 1000 + 250 for t in a) * 4 == b["offered"]
print("ok")
