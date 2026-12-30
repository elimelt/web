#!/usr/bin/env python3
"""Medians and ranges of the four recorded passes of window_bench.c, in ns per
element, written to window_bench-summary.json.

    python3 analyze_window_bench.py
"""
import json
import statistics
from pathlib import Path

here = Path(__file__).parent
runs = {"dep": {}, "indep": {}}
for number in range(1, 5):
    for line in (here / f"window_bench-pass{number}.txt").read_text().splitlines():
        parts = line.split(",")
        if len(parts) == 4 and parts[0].isdigit():
            runs[parts[1]].setdefault(int(parts[2]), []).append(float(parts[3]))

summary = {
    kind: {
        work: {"median": round(statistics.median(ns), 1), "min": min(ns), "max": max(ns), "runs": len(ns)}
        for work, ns in sorted(by_work.items())
    }
    for kind, by_work in runs.items()
}
(here / "window_bench-summary.json").write_text(json.dumps(summary, indent=1) + "\n")
print("rounds  fed by the load       fed by the counter")
for work in summary["dep"]:
    row = [f'{s["median"]:6.1f} ({s["min"]:.1f}-{s["max"]:.1f})' for s in (summary["dep"][work], summary["indep"][work])]
    print(f"{work:6d}  {row[0]:20s}  {row[1]}")
