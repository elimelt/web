#!/usr/bin/env python3
"""Summarize run.sh output: grid medians/quartiles per (store, load, offset) and the named scenarios.

Usage: python3 summarize.py RUNDIR > summary.json
"""
import csv, glob, json, os, statistics as st, sys
from collections import defaultdict

run = sys.argv[1]

def q(v, p):
    v = sorted(v)
    k = (len(v) - 1) * p
    lo, hi = int(k), min(int(k) + 1, len(v) - 1)
    return v[lo] + (v[hi] - v[lo]) * (k - lo)

grid = defaultdict(list)
for f in sorted(glob.glob(os.path.join(run, "grid-p*.csv"))):
    for r in csv.DictReader(open(f)):
        key = (int(r["store_bytes"]), int(r["load_bytes"]), int(r["load_off"]) - int(r["store_off"]))
        grid[key].append(float(r["cycles_per_step"]))
extra = defaultdict(list)
for f in sorted(glob.glob(os.path.join(run, "extra-p*.csv"))):
    for r in csv.DictReader(open(f)):
        extra[r["name"]].append(float(r["cycles_per_step"]))
W = [1, 2, 4, 8, 16, 32, 64]
pairs = {}
n = None
for s in W:
    for l in W:
        cells = []
        for d in range(-l, s + 1):
            v = grid[(s, l, d)]
            n = len(v) if n is None else min(n, len(v))
            cells.append([round(q(v, 0.5), 2), round(q(v, 0.25), 2), round(q(v, 0.75), 2)])
        pairs[f"{s}x{l}"] = cells
out = {
    "samples_per_cell": n,
    "grid": pairs,
    "extra": {k: {"n": len(v), "median": round(q(v, .5), 2), "q1": round(q(v, .25), 2),
                  "q3": round(q(v, .75), 2), "min": round(min(v), 2), "max": round(max(v), 2)}
              for k, v in extra.items()},
}
json.dump(out, sys.stdout, separators=(",", ":"))
