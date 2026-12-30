#!/usr/bin/env python3
"""pack.py OUT.json RUN...: joins the two logs of grow.sh in windows of 2 s.
For each window: MB of the file in use at its end, MB charged, % of the time
that tasks waited for memory, % that they waited for the disk, thousand lookups a second."""
import json, sys
runs = []
for name in sys.argv[2:]:
    work = [[float(x) for x in l.split()] for l in open(name + ".work")]
    psi = [l.split() for l in open(name + ".psi")]
    psi = [(float(p[0]), int(p[1]), int(p[2]), int(p[4])) for p in psi]
    end = psi[-1][0]                      # the last sample is taken as the program ends, after 60 s
    at = lambda t: min(psi, key=lambda p: abs(p[0] - (end - 60 + t)))
    rows = []
    for k in range(30):
        a, b = 2 * k, 2 * k + 2
        inside = [w for w in work if a < w[0] <= b + 0.25]
        p, q = at(a), at(b)
        rows.append([round(60 + 2 * b), round(q[1] / 2**20, 1), round((q[2] - p[2]) / 1e4 / (q[0] - p[0]), 1),
                     round((q[3] - p[3]) / 1e4 / (q[0] - p[0]), 1),
                     round(sum(w[2] for w in inside) / (0.5 * len(inside)) / 1e3, 1)])
    runs.append(rows)
json.dump(runs, open(sys.argv[1], "w"), separators=(",", ":"))
