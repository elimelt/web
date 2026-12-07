"""Summarize results.jsonl: for each configuration, the median over runs of
each run's median (p50), with the smallest and largest run median."""
import json, statistics, sys
from collections import defaultdict

rows = [json.loads(l) for l in open(sys.argv[1] if len(sys.argv) > 1 else "results.jsonl")]
g = defaultdict(list)
for r in rows:
    if r["exp"] == "state":
        key = r["cfg"]
    elif r["exp"] == "counter":
        key = f'{r["mode"]}_{r["threads"]}t' + ("_logged" if r["log"] else "")
    else:
        key = "handoff"
    g[(r["exp"], key)].append(r)

def mr(vals):
    return {"median": round(statistics.median(vals), 2), "min": round(min(vals), 2), "max": round(max(vals), 2), "runs": len(vals)}

out = defaultdict(dict)
for (exp, key), rs in sorted(g.items()):
    if exp == "state":
        out[exp][key] = {"ns_per_access": mr([r["p50"] for r in rs])}
        continue
    d = {}
    for f in ("ns_per_inc", "cas_fail_per_inc", "mean_run", "ns_per_transfer", "ns_per_handoff"):
        if f in rs[0]:
            d[f] = mr([r[f]["p50"] for r in rs])
    if "run_hist_1_to_9plus" in rs[0]:
        h = [sum(r["run_hist_1_to_9plus"][i] for r in rs) for i in range(9)]
        d["run_length_share_1_to_9plus"] = [round(x / sum(h), 3) for x in h]
    out[exp][key] = d
print(json.dumps(out, indent=1))
