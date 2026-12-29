"""Data for the note's figures, from the recorded classifiers and results.

  python figure_data.py ship   # -> the ShipIt figure's data.json
  python figure_data.py says   # -> the WhenBlind figure's data.json
  python figure_data.py floor  # -> the ExposureFloor figure's data.json
"""
import json
import sys

import numpy as np
from sklearn.datasets import load_digits
from sklearn.model_selection import train_test_split

import gain
from prep import from_json, make

FIG = "../../../../src/figures/ml/recommender-systems/bias-and-marketplace-effects/"
text = lambda a: "".join(map(str, a))


def ship():
    """Labels, the three models' choices, and the images where models differ."""
    m = from_json(json.load(open("ope-digits.json")))
    d = load_digits()
    images = train_test_split(d.data, d.target, test_size=0.5, stratify=d.target, random_state=0)[1]
    assert (make(0)["y"] == m["y"]).all()
    pictures = {}
    for k in np.nonzero(m["cand"] != m["prod"])[0]:
        pictures[int(k)] = "".join(f"{min(15, int(v)):x}" for v in images[k])
    json.dump({"source": "scikit-learn load_digits, held-out half, split 0", "label": text(m["y"]),
               "old": text(m["prod"]), "better": text(m["cand"]), "worse": text(gain.worse_model(m)),
               "pictures": pictures}, open(FIG + "ship-it/data.json", "w"), separators=(",", ":"))


def says():
    """Histograms of the estimated gain, blind logs and others apart."""
    r = json.load(open("results-gain.json"))
    out = {"from": -30, "step": 2, "bins": len(r["bins"]) - 1, "reps": r["rows"][0]["reps"], "names": gain.NAMES, "settings": []}
    trim = lambda h: [[i, v] for i, v in enumerate(h) if v]
    for s in r["rows"]:
        o = {"eps": s["eps"], "n": s["n"]}
        for model in ("better", "worse"):
            x = s[model]
            o[model] = {"truth": round(100 * x["truth"], 2), "blind": round(x["blind"], 4)}
            for k in gain.NAMES:
                o[model][k] = {"yes": round(x[k]["positive"], 4), "none": round(x[k]["undefined"], 4),
                               "blind": trim(x[k]["hist_blind"]), "seen": trim(x[k]["hist_seen"])}
        out["settings"].append(o)
    json.dump(out, open(FIG + "when-blind/data.json", "w"), separators=(",", ":"))


def floor():
    """The first group of readers: every book's readers, most first."""
    rows = [r for r in json.load(open("results-floor.json")) if r["seed"] == 0]
    out = []
    for f in (0, 5, 10, 15, 20):
        r = next(r for r in rows if r["plan"] == (f"floor {f}" if f else "top 10"))
        out.append({"floor": f, "score": round(r["score"], 4), "hits": r["hits"], "exposure": r["exposure"]})
    json.dump(out, open(FIG + "exposure-floor/data.json", "w"), separators=(",", ":"))


if __name__ == "__main__":
    {"ship": ship, "says": says, "floor": floor}[sys.argv[1]]()
