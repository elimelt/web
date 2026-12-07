"""Summarize the tinyshakespeare runs written by rnn_lab.py.

  python3 summarize.py runs/*.json > summary.json
"""

import json
import math
import statistics as st
import sys

runs = [json.load(open(p)) for p in sys.argv[1:]]
out = {}
for arch in ["vanilla", "gru", "lstm"]:
    rs = sorted((r for r in runs if r["arch"] == arch), key=lambda r: r["seed"])
    if not rs:
        continue
    vals = [r["val_final"] for r in rs]
    gn = [st.median(l["gnorm_median"] for l in r["log"]) for r in rs]
    out[arch] = {
        "hidden": rs[0]["hidden"],
        "params": rs[0]["params"],
        "seeds": [r["seed"] for r in rs],
        "val_final": vals,
        "val_mean": st.mean(vals),
        "val_min": min(vals),
        "val_max": max(vals),
        "bits_per_char_mean": st.mean(vals) / math.log(2),
        "val_curve_mean": [
            [e["step"], st.mean(r["evals"][i]["val"] for r in rs)] for i, e in enumerate(rs[0]["evals"])
        ],
        "clipped_frac": [r["clipped_frac"] for r in rs],
        "gnorm_median": gn,
        "gnorm_max": [max(l["gnorm_max"] for l in r["log"]) for r in rs],
        "rho_init": [r["rho_init"] for r in rs],
        "rho_final": [r["rho_final"] for r in rs],
        "reach_init": {k: [r["reach_init"][k] for r in rs] for k in (10, 25, 50, 99)},
        "reach_final": {k: [r["reach_final"][k] for r in rs] for k in (10, 25, 50, 99)},
        "cpu_seconds": [r["cpu_seconds"] for r in rs],
    }
json.dump(out, sys.stdout, indent=1)
