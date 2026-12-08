"""Summarize verify.json, cycles.json and fpga.jsonl into summary.txt.

Usage: python summarize.py OUTDIR
"""
import json, os, statistics as st, sys

out = sys.argv[1]
ver = json.load(open(os.path.join(out, "verify.json")))
cyc = json.load(open(os.path.join(out, "cycles.json")))
rows = [json.loads(l) for l in open(os.path.join(out, "fpga.jsonl"))]
lines = []
p = lines.append

p("Netlist check at W = 8 (all 65,025 pairs, every cycle, every signal):")
for d, v in ver.items():
    p(f"  {d:11s} signal-cycles compared {v['compared_signal_cycles']:,}, mismatches {v['mismatched_signal_cycles']}, "
      f"wrong results {v['result_errors']}; latency mean {v['latency_mean']:.2f}, median {v['latency_median']:.0f}, "
      f"p99 {v['latency_p99']:.0f}, max {v['latency_max']} at (x, y) = {tuple(v['argmax'])}")

p("")
p("Latency, cycles from start to ready, 20,000 random pairs per seed (seeds 1, 2, 3):")
for W in (8, 16, 32):
    for d in ("subtractive", "binary"):
        rs = [r[d] for r in cyc if r["W"] == W]
        f = lambda k: "/".join(f"{r[k]:g}" if isinstance(r[k], int) else f"{r[k]:.1f}" for r in rs)
        p(f"  W={W:2d} {d:11s} mean {f('mean')}  median {f('median')}  p99 {f('p99')}  max {f('max')}")

p("")
p("iCE40 HX8K, nextpnr post-route Fmax over seeds 1-5 (MHz), logic cells, and time to result:")
for d in ("subtractive", "binary"):
    for W in (8, 16, 32):
        rs = [r for r in rows if r["design"] == d and r["W"] == W]
        fm = sorted(r["fmax_route"] for r in rs)
        med = st.median(fm)
        c = rs[0]["cells"]
        ffs = sum(v for k, v in c.items() if k.startswith("SB_DFF"))
        meds = [r[d]["median"] for r in cyc if r["W"] == W]
        mlat = st.median(meds)
        p(f"  {d:11s} W={W:2d} LCs {rs[0]['lcs']:3d} (LUT4 {c['SB_LUT4']}, carry {c['SB_CARRY']}, FF {ffs})  "
          f"Fmax median {med:.1f} range {fm[0]:.1f}-{fm[-1]:.1f}  "
          f"median latency {mlat:g} cycles -> {mlat / med * 1000:.0f} ns")
open(os.path.join(out, "summary.txt"), "w").write("\n".join(lines) + "\n")
print("\n".join(lines))
