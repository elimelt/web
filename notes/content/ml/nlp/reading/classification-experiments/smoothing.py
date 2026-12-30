"""Numbers behind the smoothing slider, the zero counts and the NOT_ trick.

Usage: python smoothing.py DATA_DIR smoothing.json

Ten published folds, vocabulary from the training fold (its 5,000 most frequent
words, as in the figure, or all of them). A review with one word never seen in
good reviews and another never seen in bad ones has two zero products at
alpha = 0 and gets no answer; it counts as wrong.
"""
import json
import re
import sys
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import CountVectorizer

from nb_bench import MNB, TOKEN, load, summarize

ALPHAS = [0, 0.01, 0.1, 1, 3, 10, 100, 1000]
NEGATION = re.compile(r"^(not|no|never|cannot|.*n't)$")


def fold_of(X, train, size):
    """Columns of the training folds' most frequent words, ties alphabetical."""
    n = np.asarray(X[train].sum(axis=0)).ravel()
    order = np.argsort(-n, kind="stable")
    return np.sort(order[: size or int((n > 0).sum())])


def log_odds(Xtr, ytr, Xte, alpha):
    """Log-odds per review; nan where both products are zero."""
    c = np.vstack([np.asarray(Xtr[ytr == k].sum(axis=0)).ravel() for k in (0, 1)]) + alpha
    with np.errstate(divide="ignore"):
        ll = np.log(c) - np.log(c.sum(axis=1, keepdims=True))
    zero = np.isneginf(ll)
    s = Xte @ np.where(zero, 0, ll).T
    hit = (Xte @ zero.T.astype(float)) > 0
    out = s[:, 1] - s[:, 0]
    out[hit[:, 0]] = np.inf
    out[hit[:, 1]] = -np.inf
    out[hit[:, 0] & hit[:, 1]] = np.nan
    return out


def tag(text):
    """SLP3 B.4: NOT_ before every word from a negation to the next punctuation."""
    out, on = [], False
    for t in text.lower().split():
        if not re.search(r"[a-z0-9]", t):
            on = False
            continue
        out.append(f"NOT_{t}" if on else t)
        on = on or bool(NEGATION.match(t))
    return out


def main(data, out):
    docs, y, folds = load(data)
    res = {}
    X = CountVectorizer(token_pattern=TOKEN).fit_transform(docs).astype(float).tocsr()
    for name, size in (("5000", 5000), ("all", None)):
        rows = {a: [] for a in ALPHAS}
        share, none, one = {a: [] for a in ALPHAS}, 0, 0
        for f in range(10):
            tr, te = np.where(folds != f)[0], np.where(folds == f)[0]
            cols = fold_of(X, tr, size)
            Xtr, Xte = X[tr][:, cols], X[te][:, cols]
            for a in ALPHAS:
                s = log_odds(Xtr, y[tr], Xte, a)
                rows[a].append(np.mean(np.where(s > 0, 1, np.where(s < 0, 0, -1)) == y[te]))
                share[a].append(np.mean(s > 0))
                if a == 0:
                    none += int(np.isnan(s).sum())
                    one += int(np.isinf(s).sum())
                if a == 1:
                    ref = MNB(1.0).fit(Xtr, y[tr]).joint(Xte)
                    assert np.allclose(s, ref[:, 1] - ref[:, 0])
        res[name] = {"accuracy": {str(a): summarize(v) for a, v in rows.items()},
                     "share_called_good": {str(a): float(np.mean(v)) for a, v in share.items()},
                     "alpha_0_no_answer_of_2000": none, "alpha_0_decided_by_a_zero_of_2000": one}
    neg = {}
    split = lambda t: [w for w in t.lower().split() if re.search(r"[a-z0-9]", w)]
    for name, an in (("plain", split), ("NOT_", tag)):
        Z = CountVectorizer(analyzer=an).fit_transform(docs).astype(float).tocsr()
        for binary in (False, True):
            acc = []
            for f in range(10):
                tr, te = np.where(folds != f)[0], np.where(folds == f)[0]
                cols = fold_of(Z, tr, None)
                acc.append((MNB(1.0, binary).fit(Z[tr][:, cols], y[tr]).predict(Z[te][:, cols]) == y[te]).mean())
            neg[f"{name}{' presence' if binary else ' counts'}"] = summarize(acc)
    v = CountVectorizer(analyzer=tag)
    X = v.fit_transform(docs).astype(float)
    m = MNB(1.0).fit(X, y)
    probe = ["good", "NOT_good", "bad", "NOT_bad", "boring", "NOT_boring", "funny", "NOT_funny"]
    neg["weights"] = {w: {"good": int(X[y == 1][:, v.vocabulary_[w]].sum()), "bad": int(X[y == 0][:, v.vocabulary_[w]].sum()),
                          "weight": float(m.log_lik[1, v.vocabulary_[w]] - m.log_lik[0, v.vocabulary_[w]])} for w in probe}
    res["negation"] = neg
    Path(out).write_text(json.dumps(res, indent=1) + "\n")


if __name__ == "__main__":
    main(*sys.argv[1:3])
