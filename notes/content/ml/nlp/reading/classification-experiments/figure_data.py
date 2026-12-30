"""Writes the figure's model and the reference values its test checks.

Usage:
    python figure_data.py DATA_DIR OUT_DIR [--vocab 5000]

The figure's model is multinomial NB trained on all 2,000 reviews with the
vocabulary cut to the VOCAB most frequent words (ties broken alphabetically,
as scikit-learn's CountVectorizer(max_features=...) does). nb-figure.json holds
the per-class token counts; the figure smooths them in the browser.
nb-figure-expected.json holds scikit-learn MultinomialNB's output on the same
counts for a few texts at the smoothing values of the slider.
"""
import argparse
import json
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.naive_bayes import MultinomialNB

from nb_bench import TOKEN, load

PRESETS = [
    "Shrek is a boring mess",
    "Shrek is a stupid boring mess",
    "Shrek is a boring mess Shrek is a boring mess",
    "Seagal is wonderful",
    "Kung is boring",
    "Fu is boring",
    "Kung fu is boring",
    "good",
    "not good",
    "not bad at all, and never boring",
    "the acting was wooden but the script was clever and the ending surprised me",
    "Barbenheimer",
]
ALPHAS = [0.01, 0.1, 1, 10, 100, 1000]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("data"); ap.add_argument("out"); ap.add_argument("--vocab", type=int, default=5000)
    a = ap.parse_args()
    docs, y, _ = load(a.data)
    v = CountVectorizer(token_pattern=TOKEN, lowercase=True, max_features=a.vocab)
    X = v.fit_transform(docs)
    words = v.get_feature_names_out()
    pos = np.asarray(X[y == 1].sum(axis=0)).ravel().astype(int)
    neg = np.asarray(X[y == 0].sum(axis=0)).ravel().astype(int)
    # Order by total frequency so a reader of the file sees the common words first.
    order = np.lexsort((words, -(pos + neg)))
    data = {"source": "Pang & Lee polarity v2.0 (NLTK movie_reviews), all 2,000 reviews",
            "token": TOKEN, "docs": [int((y == 0).sum()), int((y == 1).sum())],
            "words": " ".join(words[order]), "neg": neg[order].tolist(), "pos": pos[order].tolist()}
    out = Path(a.out)
    (out / "nb-figure.json").write_text(json.dumps(data, separators=(",", ":")))
    T = v.transform(PRESETS)
    exp = []
    for alpha in ALPHAS:
        m = MultinomialNB(alpha=alpha).fit(X, y)  # classes_ = [0 (neg), 1 (pos)]
        lp = m.predict_log_proba(T)
        llr = m.feature_log_prob_[1] - m.feature_log_prob_[0]
        idx = {w: i for i, w in enumerate(words)}
        probe = ["bad", "boring", "terrific", "seagal", "shrek", "mess", "the", "nbsp"]
        exp.append({"alpha": alpha,
                    "log_proba": {t: [float(lp[i, 0]), float(lp[i, 1])] for i, t in enumerate(PRESETS)},
                    "predict": {t: int(p) for t, p in zip(PRESETS, m.predict(T))},
                    "llr": {w: float(llr[idx[w]]) for w in probe if w in idx}})
    analyzer = v.build_analyzer()
    tokens = {t: analyzer(t) for t in PRESETS}
    (out / "nb-figure-expected.json").write_text(json.dumps({"presets": PRESETS, "tokens": tokens, "runs": exp}, indent=1))
    print(len(words), "words;", (out / "nb-figure.json").stat().st_size, "bytes")
    m = MultinomialNB(alpha=1).fit(X, y)
    for t, row in zip(PRESETS, m.predict_proba(T)):
        print(f"{row[1]:.4f}  {t}")


if __name__ == "__main__":
    main()
