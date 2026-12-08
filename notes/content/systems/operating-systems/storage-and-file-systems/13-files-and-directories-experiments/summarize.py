#!/usr/bin/env python3
"""Medians, minima and maxima (and block reads per call) from lookup_bench.py runs.

    python3 -I summarize.py lookup_run1.json lookup_run2.json > summary.json

Times are ns per call for the warm state and microseconds per call for the
cold states. In run 1 the "memory" state did not keep the block cache (it
counted the same reads as "disk", and both went to disk), so only its warm and
disk states are summarized.
"""
import json, statistics as st, sys

out = {}
for i, path in enumerate(sys.argv[1:], 1):
    d = json.load(open(path))
    run = out[f"run{i}"] = {"kernel": d["kernel"], "warm_ns": {}, "warm_nodirindex_ns": {}}
    for k, v in d["warm"].items():
        run["warm_ns"][k] = {"median": st.median(v), "min": min(v), "max": max(v)}
    for k, v in d["warm_nodirindex"].items():
        run["warm_nodirindex_ns"][k] = {"median": st.median(v), "min": min(v), "max": max(v)}
    for tier in (["disk"] if i == 1 else ["memory", "disk"]):
        run[tier + "_us"] = {
            k: {"median": round(st.median(x["ns"] for x in v) / 1000, 1),
                "min": round(min(x["ns"] for x in v) / 1000, 1),
                "max": round(max(x["ns"] for x in v) / 1000, 1),
                "reads": sorted({x["reads"] for x in v}),
                "errno": sorted({x["err"] for x in v}), "n": len(v)}
            for k, v in d[tier].items()}
json.dump(out, sys.stdout, indent=1)
print()
