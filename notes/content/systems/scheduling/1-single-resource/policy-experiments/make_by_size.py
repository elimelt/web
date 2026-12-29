"""Data of the response-time-by-size figure, from summary.json (load 0.9).

One row per range of job sizes: share of jobs, smallest and largest size, a
typical size, and the mean response time of each policy, averaged over the five
seeds. The trace has millisecond resolution, so the three buckets up to 1 ms
become one. The typical size is SRPT's mean response over its mean slowdown at
load 0.5, which is the mean size weighted by a nearly constant slowdown.

Run: python3 make_by_size.py > <figure folder>/data.json
"""
import json

runs = json.load(open("summary.json"))["poisson"]
g = lambda x: float(f"{x:.3g}")
low = runs["0.5"]["srpt"]["buckets"]
rows = []
for group in [[0, 1, 2]] + [[k] for k in range(3, 13)]:
    share = [low[k]["pct"][1] - low[k]["pct"][0] for k in group]
    avg = lambda xs: sum(x * s for x, s in zip(xs, share)) / sum(share)
    rows.append({
        "share": round(sum(share), 3),
        "from": g(low[group[0]]["size_range"][0]),
        "to": g(low[group[-1]]["size_range"][1]),
        "size": g(avg([low[k]["mean_response"]["mean"] / low[k]["mean_slowdown"]["mean"] for k in group])),
        "time": {p: g(avg([v["buckets"][k]["mean_response"]["mean"] for k in group])) for p, v in runs["0.9"].items()},
    })
print(json.dumps({"mean": {p: g(v["mean_response"]["mean"]) for p, v in runs["0.9"].items()}, "rows": rows}, separators=(",", ":")))
