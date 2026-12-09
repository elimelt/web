"""Summarize results.jsonl: per configuration and loss rate, the measured
efficiency (mean, min, max over seeds), the slot model on the same loss draws,
and the closed form. Also writes the figure's data file.

  python3 summarize.py results.jsonl ../../../../../quartz-site/plugins/mdx/src/components/arq-trace/data.ts > summary.txt
"""

import json
import statistics as st
import sys
from collections import defaultdict

rows = [json.loads(l) for l in open(sys.argv[1])]
groups = defaultdict(list)
for r in rows:
    groups[(r["config"], r["proto"], r["W"], r["p"])].append(r)

order = ["sw", "gbn12", "sr12", "sr32"]
print("config  p     n  measured mean [min, max]   model mean  closed  |meas-model| max  rtt_p50  rtt_p99 max")
series = defaultdict(list)
for key in sorted(groups, key=lambda k: (order.index(k[0]), k[3])):
    g = groups[key]
    e = [r["eff"] for r in g]
    m = [r["model_eff"] for r in g]
    gap = max(abs(r["eff"] - r["model_eff"]) for r in g)
    print(f"{key[0]:6s} {key[3]:.2f}  {len(g)}  {st.mean(e):.4f} [{min(e):.4f}, {max(e):.4f}]   {st.mean(m):.4f}     "
          f"{g[0]['closed_form']:.4f}  {gap:.4f}            {st.mean(r['rtt_p50'] for r in g):.2f}     {max(r['rtt_p99'] for r in g):.2f}")
    series[(key[1], key[2])].append({"p": key[3], "mean": round(st.mean(e), 4), "min": round(min(e), 4), "max": round(max(e), 4)})

ts = ["// UDP measurements (retransmission-experiments/results.jsonl, summarized by",
      "// summarize.py): efficiency per loss probability, mean and range over 3 runs.",
      "// Generated; do not edit by hand.",
      "",
      "export interface Measured {",
      '  proto: "gbn" | "sr";',
      "  W: number;",
      "  points: { p: number; mean: number; min: number; max: number }[];",
      "}",
      "",
      "export const MEASURED_A = 4;",
      "export const MEASURED: Measured[] = ["]
for (proto, W), pts in series.items():
    ts.append(f'  {{ proto: "{proto}", W: {W}, points: {json.dumps(pts).replace(chr(34) + "p" + chr(34), "p").replace(chr(34) + "mean" + chr(34), "mean").replace(chr(34) + "min" + chr(34), "min").replace(chr(34) + "max" + chr(34), "max")} }},')
ts.append("];")
open(sys.argv[2], "w").write("\n".join(ts) + "\n")
