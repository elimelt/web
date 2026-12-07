"""Summarize results.jsonl into a table: median/min/max post-route Fmax over seeds,
post-placement estimate, critical-path makeup (median seed), LUT levels, LCs."""
import json, sys, statistics as st
rows = [json.loads(l) for l in open(sys.argv[1])]
keys = []
for r in rows:
    k = (r["design"], r["W"])
    if k not in keys: keys.append(k)
print(f"{'design':13} {'W':>4} {'LCs':>5} {'Fmax route MHz med [min,max]':>30} {'place est':>18} {'path ns':>8} {'cq':>5} {'logic':>6} {'route':>6} {'setup':>5} {'LUTlv':>5} {'carry':>5}")
for k in keys:
    g = [r for r in rows if (r["design"], r["W"]) == k]
    f = [r["fmax_route"] for r in g]; p = [r["fmax_place"] for r in g]
    m = sorted(g, key=lambda r: r["fmax_route"])[len(g)//2]
    b = m["by_type"]
    print(f"{k[0]:13} {k[1]:>4} {m['lcs']:>5} {st.median(f):>12.1f} [{min(f):.1f},{max(f):.1f}]{'':>4} "
          f"{st.median(p):>7.1f} [{min(p):.0f},{max(p):.0f}] {m['path_ns']:>8.2f} {b.get('clk-to-q',0):>5.2f} "
          f"{b.get('logic',0):>6.2f} {b.get('routing',0):>6.2f} {b.get('setup',0):>5.2f} {m['lut_levels']:>5} {m['carry_hops']:>5}")
