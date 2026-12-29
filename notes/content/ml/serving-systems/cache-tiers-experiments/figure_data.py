"""Cut results.json down to what the figures draw.  python figure_data.py"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
FIG = os.path.join(HERE, "../../../../src/figures/ml/serving-systems/cache-tiers")
res = json.load(open(os.path.join(HERE, "results.json")))

race = res["race"]
runs = [dict(ratio=float(ratio), log=[[round(t, 3), j, int(who == "loaded")] for t, j, who in r["redo"]["log"]]) for ratio, r in race["ratios"].items()]
with open(os.path.join(FIG, "tier-race/data.json"), "w") as f:
    json.dump(dict(tokens=race["tokens"], pieces=race["tokens"] // race["piece"], compute_alone=round(race["compute_alone"]["median"], 3), runs=runs), f)

disk = {q: [[int(s), *(round(v[k] / 1e6) for k in ("low", "median", "high"))] for s, v in d.items()] for q, d in res["disk"].items()}
with open(os.path.join(FIG, "piece-size/data.json"), "w") as f:
    json.dump(disk, f)
