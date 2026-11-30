#!/usr/bin/env python3
"""Reduce fsync.json and metaread.json (raw output of run_fsync.py and
run_meta_read.py) to summary.json: for each configuration, the median of the
five run medians and the range of the five.
Run as: python3 summarize.py fsync.json metaread.json summary.json"""
import json, statistics as st, sys

def agg(xs):
    return {"median": round(st.median(xs), 2), "min": round(min(xs), 2), "max": round(max(xs), 2)}

fs, mr = json.load(open(sys.argv[1])), json.load(open(sys.argv[2]))
out = {"fsync": {}, "metadata_us_per_op": {}, "reads_4KiB": {}, "jbd2": mr["jbd2"]}
for cfg, ops in fs.items():
    for op, runs in ops.items():
        if op.startswith("_"):
            continue
        out["fsync"][f"{cfg}/{op}"] = {k: agg([r[k] for r in runs]) for k in runs[0]}
for cfg, runs in mr["meta"].items():
    out["metadata_us_per_op"][cfg] = {ph: agg([r[i] for r in runs]) for i, ph in enumerate(["create", "stat", "unlink"])}
for cfg, runs in mr["read"].items():
    out["reads_4KiB"][cfg] = {k: agg([r[k] for r in runs]) for k in runs[0]}
json.dump(out, open(sys.argv[3], "w"), indent=1)
