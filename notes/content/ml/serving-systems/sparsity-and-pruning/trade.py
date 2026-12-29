"""Collect the runs behind the plot of pruning against rounding.

Reads results.json (pruning alone), ../quantization/results.json (rounding
alone) and, from OUT_DIR, combined-*.json and patterns-*.json, which it copies
into combined.json. Writes trade.json, the points the page draws: bits per
weight and the rise in perplexity in percent, a mean over seeds where there
are several. All runs score the same 256 windows of T5 v1.1 base (the two
older files report the same dense perplexity to 16 digits).

usage: python3 trade.py
"""
import glob
import json
import os
from statistics import mean

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.environ.get("OUT_DIR", "")
KEEP = os.path.join(HERE, "combined.json")

fresh = sorted(glob.glob(f"{OUT}/combined-*.json") + glob.glob(f"{OUT}/patterns-*.json")) if OUT else []
if fresh:
    json.dump({os.path.basename(p)[:-5]: json.load(open(p)) for p in fresh}, open(KEEP, "w"), indent=1)

prune = json.load(open(os.path.join(HERE, "results.json")))
rnd = json.load(open(os.path.join(HERE, "..", "quantization", "results.json")))
new = json.load(open(KEEP))
dense = prune["sweep"]["dense"]["eval"]["ppl"]
assert rnd["calibrated"]["fp"]["eval"]["ppl"] == dense
runs = [r for k, v in new.items() if k.startswith("combined") for r in v["runs"]]
for v in new.values():
    d = v["dense"]["eval"]
    assert abs(d["ppl"] / dense - 1) < 1e-6


def point(rows, bits, label):
    return {"bits": round(bits, 3), "rise": round(mean(r["eval"]["dppl_pct"] for r in rows), 3), "label": label, "seeds": len(rows)}


def together(sparsity, bits, label):
    rows = [r for r in runs if r["sparsity"] == sparsity and r["bits"] == bits]
    return [point(rows, rows[0]["bits_per_weight"], label)] if rows else []


alone = [r for r in prune["sweep"]["runs"] if r["label"] == "sparsegpt"]
int4 = [r for r in rnd["calibrated"]["runs"] if r["method"] == "gptq" and r["bits"] == 4]
int8 = [r for r in rnd["weights"]["runs"] if r["bits"] == 8 and r["gran"] == "channel"]
trade = {
    "dense": dense,
    # 16-bit values for what is kept, and one bit per weight to say where it is
    "pruned": [point([r], 16 * (1 - r["sparsity"]) + 1, f"{r['sparsity']:.0%}") for r in alone],
    "rounded": [point(int8, 8, "INT8")] + [point(int4, 4.25, "INT4")] + together(None, 3, "INT3") + together(None, 2, "INT2"),
    "both": together("0.5", 4, "50%") + together("0.75", 4, "75%"),
}
json.dump(trade, open(os.path.join(HERE, "trade.json"), "w"), indent=1)
for k, v in trade.items():
    print(k, *(v if isinstance(v, list) else [v]), sep="\n  ")
