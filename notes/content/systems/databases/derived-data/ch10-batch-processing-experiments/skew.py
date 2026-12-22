"""Reduces the three carrier joins in results.json to the skew figure's data.

Usage: python -I skew.py results.json figure-skew.json

For each job: the reducer count, the skew plan, every reduce task's records
and median duration over the runs, and the median over the runs of the
slowest reduce task, which is the time the reduce phase waits for.
"""
import json, statistics as st, sys

res_path, out_path = sys.argv[1:3]
d = json.load(open(res_path))
jobs = []
for name in ("join-carrier-r4", "join-carrier-r8", "join-carrier-r8-skewed"):
    runs = d["runs"][name]
    r = len(runs[0]["reduce"])
    tasks = []
    for p in range(r):
        xs = [next(x for x in run["reduce"] if x["task"] == p) for run in runs]
        assert len({x["records"] for x in xs}) == 1, "records differ between runs"
        tasks.append({"records": xs[0]["records"], "ms": round(st.median(x["dur"] * 1000 for x in xs), 1)})
    jobs.append({
        "name": name,
        "r": r,
        "plan": runs[0]["plan"],
        "runs": len(runs),
        "tasks": tasks,
        "slowest_ms": round(st.median(max(x["dur"] for x in run["reduce"]) * 1000 for run in runs), 1),
    })
json.dump({"source": "results.json, carrier joins", "jobs": jobs}, open(out_path, "w"), indent=1)
