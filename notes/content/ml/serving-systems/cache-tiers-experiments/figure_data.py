"""Cut results.json down to what the figures draw.  python figure_data.py"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
FIG = os.path.join(HERE, "../../../../src/figures/ml/serving-systems/cache-tiers")
res = json.load(open(os.path.join(HERE, "results.json")))

race = res["race"]
runs = [dict(ratio=float(ratio), log=[[round(t, 3), j, count, int(who == "loaded")] for t, j, count, who in r["log"]]) for ratio, r in race["ratios"].items()]
with open(os.path.join(FIG, "tier-race/data.json"), "w") as f:
    json.dump(dict(tokens=race["tokens"], piece=race["piece"], whole=round(race["whole"]["median"], 3), chunks=round(race["chunks"]["median"], 3), runs=runs), f)

disk = [[int(s), *(round(v[k] / 1e6) for k in ("low", "median", "high"))] for s, v in res["disk"]["bytes_per_s"].items()]
with open(os.path.join(FIG, "piece-size/data.json"), "w") as f:
    json.dump(disk, f)
