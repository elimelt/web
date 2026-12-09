"""Summarizes ps_bench.py records: one entry per (workers, scenario, rule)
with the mean and the min-max range over seeds.

  python3 summarize.py runs-n4.jsonl runs-n16.jsonl > summary.json
"""

import json
import sys
from collections import defaultdict


def label(r):
    if r["mode"] == "bsp":
        return "bsp"
    if r["mode"] == "async":
        return "async"
    return f"ssp{r['s']}"


def stat(xs, nd=3):
    return {"mean": round(sum(xs) / len(xs), nd), "min": round(min(xs), nd), "max": round(max(xs), nd)}


groups = defaultdict(list)
for path in sys.argv[1:]:
    for line in open(path):
        r = json.loads(line)
        groups[(r["n"], r["scenario"], label(r))].append(r)

bsp_rate = {}
for (n, sc, lab), rs in groups.items():
    if lab == "bsp":
        bsp_rate[(n, sc)] = {r["seed"]: r["pushes_per_s"] for r in rs}

out = []
for (n, sc, lab), rs in sorted(groups.items()):
    rs.sort(key=lambda r: r["seed"])
    base = bsp_rate.get((n, sc), {})
    out.append({
        "n": n,
        "scenario": sc,
        "rule": lab,
        "seeds": [r["seed"] for r in rs],
        "pushes_per_s": stat([r["pushes_per_s"] for r in rs], 1),
        "speedup_vs_bsp": stat([r["pushes_per_s"] / base[r["seed"]] for r in rs if r["seed"] in base]),
        "wait_fraction": stat([sum(r["wait_s"]) / (n * r["wall_s"]) for r in rs]),
        "delay_mean": stat([r["delay_mean"] for r in rs]),
        "delay_p99": stat([r["delay_p99"] for r in rs], 1),
        "delay_max": stat([r["delay_max"] for r in rs], 0),
        "final_test_acc": stat([r["final_test_acc"] for r in rs], 4),
        "final_test_loss": stat([r["final_test_loss"] for r in rs], 4),
        "per_worker_pushes": [r["per_worker_pushes"] for r in rs],
    })
json.dump(out, sys.stdout, indent=1)
sys.stdout.write("\n")
