"""Medians and quartiles of runs.csv, written to summary.json for the figure."""
import csv
import json
import os
from collections import defaultdict
from statistics import quantiles

HERE = os.path.dirname(os.path.abspath(__file__))
runs = defaultdict(list)
owner = defaultdict(list)
with open(f"{HERE}/runs.csv") as f:
    for row in csv.DictReader(f):
        key = (row["way"], int(row["cores"]), int(row["lines"]))
        runs[key].append(float(row["per_update"]))
        if row["owner"]:
            owner[key].append(float(row["owner"]))

out = []
for key in sorted(runs):
    low, mid, high = (round(q) for q in quantiles(runs[key], n=4, method="inclusive"))
    one = dict(zip(("way", "cores", "lines"), key), mid=mid, low=low, high=high)
    if key in owner:
        one["owner"] = round(quantiles(owner[key], n=2, method="inclusive")[0])
    out.append(one)
with open(f"{HERE}/summary.json", "w") as f:
    f.write("[\n" + ",\n".join(json.dumps(o) for o in out) + "\n]\n")
