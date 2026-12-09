"""Summarize results.jsonl into results.json (per configuration: every run's
statistics plus min/median/max across runs) and print the MEASURED table for
the pool-compare figure's data.ts.

usage: python3 summarize.py results.jsonl results.json > measured.ts.txt
"""
import json, statistics, sys
from collections import defaultdict

runs = [json.loads(l) for l in open(sys.argv[1])]
groups = defaultdict(list)
for r in runs:
    groups[(r["dist"], r["rho"], r["mode"])].append(r)
fields = ["R_mean", "R_p50", "R_p99", "R_p999", "W_mean", "P_wait", "svc_mean", "svc_cv2",
          "svc_overrun_us", "turnaround_us", "reply_us_mean", "send_late_us_mean"]
out = []
for (dist, rho, mode), rs in sorted(groups.items()):
    rs.sort(key=lambda r: r["seed"])
    e = {"dist": dist, "rho": rho, "mode": mode, "c": rs[0]["c"], "n_per_run": rs[0]["n"],
         "seeds": [r["seed"] for r in rs], "received": [r["received"] for r in rs]}
    for f in fields:
        v = [r[f] for r in rs if f in r]
        if v:
            e[f] = {"runs": [round(x, 4) for x in v], "min": round(min(v), 4),
                    "median": round(statistics.median(v), 4), "max": round(max(v), 4)}
    out.append(e)
json.dump(out, open(sys.argv[2], "w"), indent=1)

key = {"exp": "exp", "bimodal": "bi5"}
lines = ["export const MEASURED: Record<string, MeasuredLoad[]> = {"]
for dist in ("exp", "bimodal"):
    rhos = sorted({r for (d, r, m) in groups if d == dist})
    if not rhos:
        continue
    lines.append(f"  {key[dist]}: [")
    for rho in rhos:
        parts = []
        for mode in ("separate", "shared", "fast"):
            rs = sorted(groups[(dist, rho, mode)], key=lambda r: r["seed"])
            cells = ", ".join(f"{{ mean: {r['R_mean']:.3f}, p99: {r['R_p99']:.2f} }}" for r in rs)
            parts.append(f"{mode}: [{cells}]")
        lines.append(f"    {{ rho: {rho}, runs: {{ " + ", ".join(parts) + " } },")
    lines.append("  ],")
lines.append("};")
print("\n".join(lines))
