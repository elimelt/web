"""Checks quorums.json (from quorums.go) against the Python simulator beside
it, wherever both have the same point, and against exact limits.

    python3 compare_quorums.py
"""

import json
import math
import pathlib

import numpy as np

from dynsim import Failures, simulate, stale_thresholds

here = pathlib.Path(__file__).parent
go = json.loads((here / "quorums.json").read_text())
old = json.loads((here / "results.json").read_text())
trials = go["trials"]
worst, compared = 0.0, 0


def check(name, p, n, q, m):
    """Two counts of the same chance agree within five standard errors."""
    global worst, compared
    pool = max((p * n + q * m) / (n + m), 1 / (n + m))
    z = abs(p - q) / math.sqrt(pool * (1 - pool) * (1 / n + 1 / m))
    worst, compared = max(worst, z), compared + 1
    assert z < 5, f"{name}: {p} against {q}, {z:.1f} standard errors"


def curve(kind, down, R, W, disk="disk"):
    return next(c for c in go[kind] if (c["down"], c["R"], c["W"], c["disk"]) == (down, R, W, disk))


# Every curve in the recorded Python run that the note's plots also have.
for r in old["failures"]:
    if r["outage_ms"] != 10000 or not r["sloppy"] or r["f"] == 0:
        continue
    times = go["times"]["down"]
    for t, s in zip(r["t_ms"], r["p_stale"]):
        p = curve("down", r["f"], r["R"], r["W"])["stale"][times.index(t)]
        check(f"recorded {r['f']} {r['R']}{r['W']} t={t}", p, trials["down"], s["mean"], 5 * 500_000)

# The other settings of R and W, simulated afresh with the Python code.
rng = np.random.default_rng(2007)
n = 400_000
for f in (0.01, 0.05, 0.1):
    for R in (1, 2, 3):
        for W in (1, 2, 3):
            for t in (0, 100, 5000, 100000):
                p = curve("down", f, R, W)["stale"][go["times"]["down"].index(t)]
                out = simulate(rng, "LNKD-DISK", 3, R, W, t, n, Failures(f, 10000.0, 1000.0))
                both = out["write_ok"] & out["read_ok"]
                check(f"fresh {f} {R}{W} t={t}", p, trials["down"], out["stale"][both].mean(), both.sum())

for disk, profile in (("disk", "LNKD-DISK"), ("ssd", "LNKD-SSD")):
    for R in (1, 2, 3):
        for W in (1, 2, 3):
            th = stale_thresholds(rng, profile, 3, R, W, 1_000_000)
            for t, p in zip(go["times"]["up"], curve("up", 0, R, W, disk)["stale"]):
                check(f"up {disk} {R}{W} t={t}", p, trials["up"], (th > t).mean(), len(th))
                if R + W > 3:
                    assert p == 0

print(f"{compared} points agree; the furthest apart is {worst:.1f} standard errors")
