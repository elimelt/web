"""Naive Bayes with the added amount chosen, and its probabilities repaired.

Usage: python tuned.py DATA_DIR tuned.json

The learning curve uses the subsets, test folds and vocabularies of nb_bench.py,
so its rows pair with the logistic regression runs stored in
results-learning-curve.json. The amount added to each count is chosen by 5-fold
cross-validation inside each subset; ties go to the value nearest one.

The repair is Platt scaling: on the training reviews, score each with a model
that didn't count it, then fit p = 1 / (1 + exp(-(a * score + b))) to those
scores. The ten test folds take no part.
"""
import json
import sys
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold

from nb_bench import MNB, TOKEN, load, summarize
from smoothing import fold_of
from twins import summary

AMOUNTS = [1, 3, 0.3, 10, 0.1, 30]
SIZES = [20, 50, 100, 200, 400, 800, 1800]


def held_out(X, y, alpha):
    """Log-odds of each review from a model trained on the other four fifths."""
    s = np.zeros(len(y))
    for tr, te in StratifiedKFold(5).split(X, y):
        cols = fold_of(X, tr, None)
        j = MNB(alpha).fit(X[tr][:, cols], y[tr]).joint(X[te][:, cols])
        s[te] = j[:, 1] - j[:, 0]
    return s


def choose(X, y):
    right = [((held_out(X, y, a) > 0) == y).mean() for a in AMOUNTS]
    return AMOUNTS[int(np.argmax(right))]


def main(data, out):
    docs, y, folds = load(data)
    # Presence, not counts: this is binary Naive Bayes throughout.
    X = CountVectorizer(token_pattern=TOKEN, binary=True).fit_transform(docs).astype(np.float64).tocsr()
    acc, amounts = {s: [] for s in SIZES}, {s: [] for s in SIZES}
    raw, fixed, full, slopes = np.zeros(len(y)), np.zeros(len(y)), np.zeros(len(y)), []
    for f in range(10):
        train, te = np.where(folds != f)[0], np.where(folds == f)[0]
        for seed in range(5):
            rng = np.random.default_rng(1000 * f + seed)
            pos, neg = rng.permutation(train[y[train] == 1]), rng.permutation(train[y[train] == 0])
            for s in SIZES:
                if s == 1800 and seed > 0:
                    continue
                sub = rng.permutation(np.concatenate([pos[: s // 2], neg[: s // 2]]))
                a = choose(X[sub], y[sub])
                cols = fold_of(X, sub, None)
                m = MNB(a).fit(X[sub][:, cols], y[sub])
                acc[s].append((m.predict(X[te][:, cols]) == y[te]).mean())
                amounts[s].append(a)
        cols = fold_of(X, train, None)
        j = MNB(1.0).fit(X[train][:, cols], y[train]).joint(X[te][:, cols])
        raw[te] = j[:, 1] - j[:, 0]
        platt = LogisticRegression(C=1e6).fit(held_out(X[train], y[train], 1.0)[:, None] / 10, y[train])
        fixed[te] = platt.decision_function(raw[te][:, None] / 10)
        slopes.append([float(platt.coef_[0, 0]) / 10, float(platt.intercept_[0])])
        print("fold", f, amounts[1800][-1], slopes[-1], file=sys.stderr, flush=True)
    stored = json.loads((Path(__file__).parent / "results-learning-curve.json").read_text())["learning_curve"]
    paired = {}
    for s in SIZES:
        d = np.array(stored["lr_binary"][str(s)]["folds"]) - np.array(acc[s])
        paired[s] = {"lead_of_logistic": float(d.mean()), "won": int((d > 1e-9).sum()), "tied": int((abs(d) < 1e-9).sum()), "of": len(d)}
    res = {"sizes": SIZES, "binary_mnb_tuned": {s: summarize(v) for s, v in acc.items()},
           "amounts": {s: {str(a): v.count(a) for a in sorted(AMOUNTS)} for s, v in amounts.items()},
           "against_logistic": paired,
           "platt": {"before": summary(raw, y, folds), "after": summary(fixed, y, folds), "slope_intercept": slopes}}
    Path(out).write_text(json.dumps(res, indent=1) + "\n")


if __name__ == "__main__":
    main(*sys.argv[1:3])
