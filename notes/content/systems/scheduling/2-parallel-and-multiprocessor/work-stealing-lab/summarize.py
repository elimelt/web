"""Median and min-max of bench-raw.jsonl per configuration, with speedup over
the sequential baseline (median of medians). Writes bench-summary.json."""
import json
import statistics
import sys
from collections import defaultdict

rows = [json.loads(l) for l in open(sys.argv[1]) if l.strip()]
checks = [r for r in rows if "check" in r]
rows = [r for r in rows if "check" not in r]
groups = defaultdict(list)
for r in rows:
    groups[(r["workload"], r["n"], r["mode"], r["workers"], r["cutoff"])].append(r)
seq = {(wl, n): statistics.median(r["seconds"] for r in g) for (wl, n, m, _, _), g in groups.items() if m == "seq"}
out = []
for (wl, n, mode, w, cutoff), g in sorted(groups.items()):
    secs = [r["seconds"] for r in g]
    med = statistics.median(secs)
    rec = {"workload": wl, "n": n, "mode": mode, "workers": w, "cutoff": cutoff, "runs": len(g),
           "median_s": round(med, 4), "min_s": round(min(secs), 4), "max_s": round(max(secs), 4),
           "speedup_vs_seq": round(seq[(wl, n)] / med, 3)}
    if mode != "seq":
        rec["spawns"] = g[0]["spawns"]
        rec["steals_median"] = statistics.median(r["steals"] for r in g)
        rec["steals_max"] = max(r["steals"] for r in g)
        rec["ns_per_spawn_over_seq"] = round((med - seq[(wl, n)]) / g[0]["spawns"] * 1e9, 2) if g[0]["spawns"] else None
    out.append(rec)
alone = [r["seconds"] for r in checks if r["check"] == "alone"]
pair = [r["seconds"] for r in checks if r["check"] == "pair"]
if alone:
    out.insert(0, {"cpu_check": "serial fib(40): alone on CPU 2 vs two at once on CPUs 2 and 3",
                   "alone_median_s": round(statistics.median(alone), 4), "pair_median_s": round(statistics.median(pair), 4),
                   "alone": [round(x, 4) for x in alone], "pair": [round(x, 4) for x in pair]})
json.dump(out, sys.stdout, indent=1)
print()
