"""Summarizes results.jsonl from run.sh into summary.json.

For each configuration: the median and range over the five runs of the
per-run median latency (ns), of the per-run median of calls that took more
than 8 us ("slow") and of those that did not ("fast"), and of the number of
TLB-shootdown interrupts CPU 3 took per call.

Run: python3 analyze.py results.jsonl > summary.json
"""
import json
import statistics as st
import sys
from collections import defaultdict


def spread(xs):
    xs = [x for x in xs if x is not None]
    if not xs:
        return None
    return {"median": st.median(xs), "min": min(xs), "max": max(xs)}


rows = [json.loads(line) for line in open(sys.argv[1])]
groups = defaultdict(list)
for r in rows:
    groups[(r["part"], r["op"], r["mode"], r["npages"], r["k"])].append(r)

out = []
for (part, op, mode, npages, k), rs in groups.items():
    b = rs[0]["cpu_b"]
    out.append({
        "part": part, "op": op, "mode": mode, "npages": npages, "k": k, "runs": len(rs),
        "p50_ns": spread([r["p50"] for r in rs]),
        "p99_ns": spread([r["p99"] for r in rs]),
        "fast_p50_ns": spread([r["fast_p50"] or None for r in rs]),
        "slow_p50_ns": spread([r["slow_p50"] or None for r in rs]),
        "tlb_irq_per_call_cpu3": spread([round(r["tlb"][b] / r["samples"], 4) for r in rs]),
        "slow_fraction": spread([r["slow_frac"] for r in rs]),
        "tlb_irq_per_call_cpu2": spread([round(r["tlb"][r["cpu_a"]] / r["samples"], 4) for r in rs]),
    })
json.dump(out, sys.stdout, indent=1)
print()
