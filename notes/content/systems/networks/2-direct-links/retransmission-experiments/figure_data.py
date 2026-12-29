"""python3 figure_data.py OUT: the figure's lines (window_curves.json) and dots (results.jsonl, windows.jsonl)."""

import json
import os
import sys
from collections import defaultdict

here = os.path.dirname(os.path.abspath(__file__))
runs = defaultdict(list)
for name in ("results.jsonl", "windows.jsonl"):
    path = os.path.join(here, name)
    for line in open(path) if os.path.exists(path) else ():
        r = json.loads(line)
        runs[name, r["proto"], r["W"], r["p"]].append(r["eff"])
newer = {k[1:] for k in runs if k[0] == "windows.jsonl"}
dots = [{"proto": proto, "W": w, "p": p, "mean": round(sum(v) / len(v), 4), "min": round(min(v), 4), "max": round(max(v), 4), "n": len(v)}
        for (name, proto, w, p), v in sorted(runs.items()) if name == "windows.jsonl" or (proto, w, p) not in newer]
with open(sys.argv[1], "w") as f:
    json.dump({"lines": json.load(open(os.path.join(here, "window_curves.json"))), "dots": dots}, f, separators=(",", ":"))
    f.write("\n")
