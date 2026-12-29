"""Reduces results.json to what the figure of the 200 sets needs: per load and
set, in how many of its 3 runs a deadline was missed under each policy, and
whether response-time analysis accepts the set.

  python3 dots.py results.json > dots.json
"""
import json, sys
rows = {}
for s in json.load(open(sys.argv[1]))["sets"]:
    missed = {p: sum(1 for r in s["runs"][p] if r["misses"]) for p in ("rm", "edf")}
    rows.setdefault(str(s["target_u"]), []).append([int(s["rm_rta_schedulable"]), missed["rm"], missed["edf"]])
json.dump(rows, sys.stdout, separators=(",", ":"))
