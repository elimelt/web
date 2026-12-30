"""One budget of 4,096 counters, cut into 1, 2, 4, 8 or 16 rows of a Count-Min.

Stream: the views of the 1,370,576 pages of English Wikipedia (desktop) in the
hour ending 13:00 UTC, 4 March 2026, from en13_counts.txt. Each shape is built
20 times with new random hash functions, and every table is asked for every
page. An error is the table's answer minus the page's views.
Run: python3 shape.py > shape.json      (the figure's data; 15 s)
"""
import json
from pathlib import Path
import numpy as np

TABLES, COUNTERS = 20, 4096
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


def measure(rows):
    width = COUNTERS // rows
    typical, worst, over = [], [], 0
    for seed in range(TABLES):
        e = errors(rows, width, seed)
        typical.append(float(np.median(e)))
        worst.append(int(e.max()))
        over += int((e > np.e * N / width).sum())
    # over: the share of all answers beyond the bound e N / width
    return {"rows": rows, "width": width, "typical": round(np.mean(typical)),
            "worst": sorted(worst), "over": over / (n * TABLES)}


print(json.dumps({"pages": n, "views": N, "largest": int(views[0]), "once": round(float((views == 1).mean()), 4),
                  "tables": TABLES, "shapes": [measure(r) for r in (1, 2, 4, 8, 16)]}))
