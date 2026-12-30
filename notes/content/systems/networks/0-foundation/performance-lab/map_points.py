"""Medians of map-runs.json for the note's map, and how far the model is off.

    python3 map_points.py              # writes map-points.json
"""

import json
from collections import defaultdict
from statistics import median

from transfer import transfer_time

runs = json.load(open("map-runs.json"))
points = []
for c in runs.values():
    groups = defaultdict(list)
    for t in c["trials"]:
        groups[t["mode"], t["n"]].append(t["ms"])
    for (mode, n), ms in sorted(groups.items()):
        new = mode == "fresh"
        model = 1e3 * transfer_time(n, c["rate_mbit"] * 1e6, c["rtt_ms"] / 1e3, 10 if new else 10**9, new)
        points.append({"rate": c["rate_mbit"], "rtt": c["rtt_ms"], "new": new, "size": n, "ms": round(median(ms), 3)})
        off = median(ms) - model
        print(f"{c['rate_mbit']:>5} Mbit/s {c['rtt_ms']:>4} ms {'new ' if new else 'open'} {n:>10} B  {len(ms)} runs"
              f"  {min(ms):9.2f} {median(ms):9.2f} {max(ms):9.2f} ms  model {model:9.2f}  {off:+8.2f} ms {off / model:+6.1%}")
json.dump(points, open("map-points.json", "w"), separators=(",", ":"))
