"""One budget of 4,096 counters, cut into 1, 2, 4, 8 or 16 rows of a Count-Min.

Stream: the views of the 1,370,576 pages of English Wikipedia (desktop) in the
hour ending 13:00 UTC, 4 March 2026, from en13_counts.txt. Every page is asked
for. "Too high by" is estimate minus views; each figure is the mean of 4 draws
of random hash functions.
Run: python3 shape.py > shape.json      (the figure's data; 5 s)
     python3 shape.py 262144            (another budget, as a table)
"""
import json, sys
from pathlib import Path
import numpy as np

counts = np.loadtxt(Path(__file__).parent / "en13_counts.txt", dtype=np.int64)
counts = counts[np.argsort(-counts[:, 0])]
views = np.repeat(counts[:, 0], counts[:, 1])        # one entry per page, largest first
n, N = len(views), int(views.sum())


def errors(rows, width, seed):
    rng = np.random.default_rng(1000 * seed + rows)
    est = None
    for _ in range(rows):
        cell = rng.integers(0, width, n)
        got = np.bincount(cell, views, width)[cell]
        est = got if est is None else np.minimum(est, got)
    return est - views


def measure(budget):
    out = []
    for rows in (1, 2, 4, 8, 16):
        width = budget // rows
        e = [errors(rows, width, s) for s in range(4)]
        stat = lambda f: float(np.mean([f(x) for x in e]))
        out.append({"rows": rows, "width": width, "median": round(stat(np.median)), "p99": round(stat(lambda x: np.percentile(x, 99))),
                    "worst": round(stat(np.max)), "mean": round(stat(np.mean)), "main": round(stat(lambda x: x[0])),
                    "over": stat(lambda x: (x > np.e * N / width).mean()),
                    "doubled": round(stat(lambda x: (x > views).mean()), 4)})
    return out


if len(sys.argv) > 1:
    for r in measure(int(sys.argv[1])):
        print(r)
else:
    print(json.dumps({"pages": n, "views": N, "largest": int(views[0]), "once": round(float((views == 1).mean()), 4), "shapes": measure(4096)}, indent=1))
