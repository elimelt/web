"""Write the contest figure's data from placements.json (the recorded run).

Usage: python3 make_figure_data.py placements.json \
    ../../../../src/figures/systems/kubernetes/scheduler/contest/data.json
"""
import json
import sys

d = json.load(open(sys.argv[1]))
out = {"nodes": d["nodes"], "existing": d["existing"], "sequence": d["sequence"],
       "placed": {k: v["placed"] for k, v in d["runs"].items()},
       "totals": {k: v["totals"] for k, v in d["runs"].items()}}
with open(sys.argv[2], "w") as f:
    json.dump(out, f, separators=(",", ":"))
    f.write("\n")
