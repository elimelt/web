"""The numbers of the page's two plots, from the results of measure.py."""
import json
from pathlib import Path

HERE = Path(__file__).parent
FIG = HERE.parents[3] / "src/figures/ml/recommender-systems/sequential-recommendation"
HALF = [None, 200, 100, 50, 20, 10, 5, 3, 2, 1, 0.5, 0.25]

cosine, ease = (json.loads((HERE / f"results-{n}.json").read_text()) for n in ("cosine", "ease"))
line = lambda r: [round(100 * r["test"][str(h)]["hit10"], 1) for h in HALF]
mean = lambda v: round(100 * sum(v) / len(v), 1)
(FIG / "fade-curve/data.json").write_text(json.dumps({"half": HALF, "cosine": line(cosine), "ease": line(ease), "shuffled": [mean(cosine["shuffled"][str(h)]) for h in HALF]}) + "\n")
part = lambda g: {"share": round(cosine[g]["readers"] / cosine["readers"], 4), "flat": cosine[g]["flat"], "fade": cosine[g]["fade"]}
(FIG / "near-split/data.json").write_text(json.dumps({"near": part("split_near"), "other": part("split_other")}) + "\n")
