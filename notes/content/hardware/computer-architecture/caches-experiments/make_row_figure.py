"""Data for the page's row length figure, from the counts and the timed runs.

  python3 make_row_figure.py > .../row-length/data.json
"""
import json
import statistics
from collections import defaultdict

LO, HI = 200, 300
counts = {}
for line in open("out/row_sweep.txt"):
    n, _, l1, *_ = line.split()
    counts[int(n)] = float(l1)
runs = defaultdict(list)
for line in open("out/transpose-sweep.jsonl"):
    r = json.loads(line)
    runs[r["n"]].append(r["ns_per_elem"])
sizes = range(LO, HI + 1)
print(json.dumps({
    "from": LO,
    "misses": [counts[n] for n in sizes],
    "ns": [statistics.median(runs[n]) for n in sizes],
}))
