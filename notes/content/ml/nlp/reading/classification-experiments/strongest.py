"""The figure's strongest words, counting every use or counting reviews.

Usage: python strongest.py DATA_DIR strongest.json

Same 5,000 words and 2,000 reviews as the figure, alpha = 1. Also the counts
quoted in the text.
"""
import json
import sys
from pathlib import Path

import numpy as np

from nb_bench import load, vectorize

QUOTED = "boring mess good not never jackie chan shrek seagal steven nbsp".split()


def main(data, out):
    docs, y, _ = load(data)
    X, _, v = vectorize(docs, docs[:1], 5000)
    words = v.get_feature_names_out()
    res = {"together": {}}
    table = {}
    for name, M in (("uses", X), ("reviews", (X > 0).astype(float))):
        good, bad = (np.asarray(M[y == c].sum(axis=0)).ravel() for c in (1, 0))
        w = np.log((good + 1) / (good + 1).sum()) - np.log((bad + 1) / (bad + 1).sum())
        table[name] = (good, bad, w)
        order = np.argsort(w, kind="stable")
        res[f"by_{name}"] = {"words_good": int(good.sum()), "words_bad": int(bad.sum()),
                             "bad": [[words[i], round(float(w[i]), 2)] for i in order[:12]],
                             "good": [[words[i], round(float(w[i]), 2)] for i in order[::-1][:12]]}
    # Mean weight of a word in running text, by the amount added to the counts.
    good, bad, _ = table["uses"]
    for a in (1, 10, 100):
        w = np.log((good + a) / (good + a).sum()) - np.log((bad + a) / (bad + a).sum())
        res.setdefault("mean_weight_of_a_word", {})[a] = round(float((w * (good + bad)).sum() / (good + bad).sum()), 4)
    at = v.vocabulary_
    res["quoted"] = {q: {k: [int(t[0][at[q]]), int(t[1][at[q]]), round(float(t[2][at[q]]), 3)] for k, t in table.items()} for q in QUOTED}
    B = (X > 0).toarray()
    for a, b in (("jackie", "chan"), ("steven", "seagal")):
        res["together"][f"{a} {b}"] = int((B[:, at[a]] & B[:, at[b]]).sum())
    Path(out).write_text(json.dumps(res, indent=1) + "\n")


if __name__ == "__main__":
    main(*sys.argv[1:3])
