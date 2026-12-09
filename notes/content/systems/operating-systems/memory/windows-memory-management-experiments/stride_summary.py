"""stride_summary.py: median and range over runs of stride_results.jsonl.

Usage: python3 -I stride_summary.py stride_results.jsonl > stride_summary.json
"""
import json
import statistics
import sys

rows = [json.loads(line) for line in open(sys.argv[1]) if line.strip()]
out = {}
for r in rows:
    d = out.setdefault(r["mode"], {}).setdefault(str(r["stride"]), {"s": [], "minflt": []})
    d["s"].append(r["s"])
    d["minflt"].append(r["minflt"])
summary = {}
for mode, by in out.items():
    summary[mode] = {}
    for stride, d in sorted(by.items(), key=lambda kv: int(kv[0])):
        summary[mode][stride] = {"runs": len(d["s"]), "median_s": round(statistics.median(d["s"]), 3),
                                 "min_s": min(d["s"]), "max_s": max(d["s"]),
                                 "median_minflt": statistics.median(d["minflt"])}
json.dump(summary, sys.stdout, indent=1)
