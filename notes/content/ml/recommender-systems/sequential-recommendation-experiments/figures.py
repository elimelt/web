"""The numbers of the page's two plots, from the results of neighbours.py and measure.py."""
import json
from pathlib import Path

HERE = Path(__file__).parent
FIG = HERE.parents[3] / "src/figures/ml/recommender-systems/sequential-recommendation"

cosine, ease = (json.loads((HERE / f"results-{n}.json").read_text()) for n in ("neighbours-cosine", "ease"))
half, curve = cosine["halves"], cosine["curve"]
mean = lambda v: round(100 * sum(v) / len(v), 1)
line = {"cosine": [mean([curve[str(h)]["test"]]) for h in half], "ease": [mean([ease["test"][str(h)]["hit10"]]) for h in half], "shuffled": [mean(curve[str(h)]["shuffled"]) for h in half]}
(FIG / "fade-curve/data.json").write_text(json.dumps({"half": half, **line}) + "\n")
part = lambda g: {"share": round(g["readers"] / ease["readers"], 4), "flat": g["alike"], "fade": g["fade"]}
(FIG / "near-split/data.json").write_text(json.dumps({"near": part(cosine["split"]["near"]), "other": part(cosine["split"]["other"])}) + "\n")
