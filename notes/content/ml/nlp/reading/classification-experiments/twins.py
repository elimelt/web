"""What happens when every word has a twin that occurs exactly where it does.

Usage: python twins.py DATA_DIR twins.json

The presence matrix is copied 1, 2 and 4 times side by side, in training and in
test, so each word becomes k features that always agree. Ten published folds,
vocabulary from the training fold. Binary Naive Bayes with alpha = 1; logistic
regression (liblinear, L2) with C chosen by inner 5-fold cross-validation from
powers of two, again for every k. Log loss is computed from the log-odds and
isn't clipped. Also recomputes the confidence of Naive Bayes on word counts.
"""
import json
import sys
import warnings
from pathlib import Path

import numpy as np
from scipy.sparse import hstack
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.linear_model import LogisticRegressionCV

from nb_bench import MNB, TOKEN, load
from smoothing import fold_of

# Written for scikit-learn 1.9; 1.10 renames C and warns about liblinear.
warnings.filterwarnings("ignore", category=FutureWarning)

COPIES = (1, 2, 4)
CS = [2.0 ** e for e in range(-9, 3)]


def summary(score, y, folds):
    """score: log-odds of positive for every held-out review."""
    right = (score > 0) == (y == 1)
    loss = np.logaddexp(0, np.where(y == 1, -score, score))
    conf = 1 / (1 + np.exp(-np.abs(score)))
    acc = np.array([right[folds == k].mean() for k in range(10)])
    ll = np.array([loss[folds == k].mean() for k in range(10)])
    sure = conf > 0.99
    return {"accuracy": acc.mean(), "accuracy_sd": acc.std(ddof=1), "log_loss": ll.mean(), "log_loss_sd": ll.std(ddof=1),
            "median_abs_score": float(np.median(np.abs(score))), "median_confidence": float(np.median(conf)),
            "share_above_0.99": float(sure.mean()), "right_when_above_0.99": float(right[sure].mean()),
            "accuracy_by_fold": acc.tolist()}


def main(data, out):
    docs, y, folds = load(data)
    nb = {k: np.zeros(len(y)) for k in COPIES}
    lr = {k: np.zeros(len(y)) for k in COPIES}
    counts = np.zeros(len(y))
    X = CountVectorizer(token_pattern=TOKEN).fit_transform(docs).astype(np.float64).tocsr()
    chosen = {k: [] for k in COPIES}
    for f in range(10):
        tr, te = np.where(folds != f)[0], np.where(folds == f)[0]
        cols = fold_of(X, tr, None)
        Xtr, Xte = X[tr][:, cols], X[te][:, cols]
        j = MNB(1.0).fit(Xtr, y[tr]).joint(Xte)
        counts[te] = j[:, 1] - j[:, 0]
        Btr, Bte = (Xtr > 0).astype(np.float64), (Xte > 0).astype(np.float64)
        for k in COPIES:
            A, B = hstack([Btr] * k).tocsr(), hstack([Bte] * k).tocsr()
            j = MNB(1.0).fit(A, y[tr]).joint(B)
            nb[k][te] = j[:, 1] - j[:, 0]
            m = LogisticRegressionCV(Cs=CS, cv=5, solver="liblinear", dual=True, max_iter=20000, scoring="accuracy").fit(A, y[tr])
            lr[k][te] = m.decision_function(B)
            chosen[k].append(float(np.ravel(m.C_)[0]))
        print("fold", f, {k: chosen[k][-1] for k in COPIES}, file=sys.stderr, flush=True)
    res = {"naive_bayes": {k: summary(nb[k], y, folds) for k in COPIES},
           "logistic": {k: summary(lr[k], y, folds) | {"chosen_C": chosen[k]} for k in COPIES},
           "naive_bayes_on_counts": summary(counts, y, folds),
           "naive_bayes_answers_changed": {k: int(((nb[k] > 0) != (nb[1] > 0)).sum()) for k in COPIES},
           "logistic_answers_changed": {k: int(((lr[k] > 0) != (lr[1] > 0)).sum()) for k in COPIES}}
    Path(out).write_text(json.dumps(res, indent=1) + "\n")


if __name__ == "__main__":
    main(*sys.argv[1:3])
