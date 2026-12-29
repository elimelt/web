#!/usr/bin/env python3
"""Writes the figure's data: 1,500 downtimes of results.json, in ms, sorted, by
the width of the random part of the wait. The draw excludes its upper end, so
widths 0 and 1 both mean no randomness; the second is a rerun and is left out.

    python3 downtime_data.py results.json > .../raft/Downtime/data.json
"""
import json
import sys

rows = {"stock": {}, "paper": {}, "prevote": {}}
for r in json.load(open(sys.argv[1]))["election"]:
    kind = "prevote" if r["mode"] == "prevote" else "paper" if r["figure2_timer"] else "stock"
    lo, hi = r["range_ms"]
    assert lo == 150 and r["trials"] == 100 and r["censored"] == 0
    if hi - lo == 1:
        continue
    rows[kind][str(hi - lo)] = sorted(round(x) for x in r["downtimes_ms"])
json.dump(rows, sys.stdout, separators=(",", ":"))
print()
