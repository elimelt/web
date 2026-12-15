"""Summarize the compression runs (runs/train-<hook>-s<seed>.json) into
results-compress.json: per hook, the mean over seeds and the range of the
final training loss (mean of the last 20 steps), the held-out loss and the
bytes each rank sent per step once compression is active (median over steps
21 to 400); and, from the uncompressed runs, the simple noise scale B_simple
estimated with McCandlish et al. 2018, App. A.1, using each rank's local
gradient (B_small = 1024 tokens) and the AllReduced gradient
(B_big = 4 x 1024 tokens), averaged over windows of 50 steps before the
ratio is taken.

Run from this folder: python3 summarize_compress.py
"""

import glob
import json
import os
import statistics as st

HERE = os.path.dirname(os.path.abspath(__file__))
RUNS = os.path.join(HERE, "runs")
HOOKS = ["allreduce", "fp16", "bf16", "psgd4", "psgd1", "psgd1_noef"]


def agg(xs):
    return {"mean": round(st.mean(xs), 4), "min": round(min(xs), 4), "max": round(max(xs), 4)}


runs = {}
for f in sorted(glob.glob(os.path.join(RUNS, "train-*-s*.json"))):
    r = json.load(open(f))
    runs.setdefault(r["hook"], []).append(r)

out = {"hooks": {}, "b_simple": {}}
for h in HOOKS:
    rs = runs[h]
    out["hooks"][h] = {
        "seeds": sorted(r["seed"] for r in rs),
        "final_train_loss": agg([st.mean(x["loss"] for x in r["log"][-20:]) for r in rs]),
        "held_out_loss": agg([r["held_out_loss"] for r in rs]),
        "bytes_per_step": agg([st.median(x["bytes"] for x in r["log"][20:]) for r in rs]),
    }
base = out["hooks"]["allreduce"]["bytes_per_step"]["mean"]
for h in HOOKS:
    out["hooks"][h]["bytes_ratio_vs_allreduce"] = round(out["hooks"][h]["bytes_per_step"]["mean"] / base, 4)

r0 = runs["allreduce"][0]
B_small = r0["tokens_per_rank"]
B_big = B_small * r0["world"]
W = 50
windows = []
for start in range(0, len(r0["log"]), W):
    vals = []
    for r in runs["allreduce"]:
        seg = r["log"][start:start + W]
        gs = st.mean(x["g_local_sq"] for x in seg)
        gb = st.mean(x["g_global_sq"] for x in seg)
        g2 = (B_big * gb - B_small * gs) / (B_big - B_small)
        s = (gs - gb) / (1 / B_small - 1 / B_big)
        vals.append({"G2": g2, "S": s, "B_simple": s / g2, "loss": st.mean(x["loss"] for x in seg)})
    windows.append(
        {
            "steps": [start + 1, start + W],
            "loss": round(st.mean(v["loss"] for v in vals), 3),
            "B_simple_tokens": agg([v["B_simple"] for v in vals]),
        }
    )
out["b_simple"] = {"B_small_tokens": B_small, "B_big_tokens": B_big, "window": W, "windows": windows}
out["params"] = r0["params"]
out["corpus_bytes"] = r0["corpus_bytes"]
out["env"] = r0["env"]
with open(os.path.join(HERE, "results-compress.json"), "w") as f:
    json.dump(out, f, indent=1)
print(json.dumps(out, indent=1))
