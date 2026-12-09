"""Multinomial Naive Bayes on the Pang & Lee polarity v2.0 corpus (NLTK movie_reviews).

Usage:
    curl -LO https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/corpora/movie_reviews.zip
    unzip movie_reviews.zip
    python nb_bench.py movie_reviews results.json --only stats models alpha vocab
    python nb_bench.py movie_reviews results-learning-curve.json --only learning_curve
    flock /tmp/locks/bench.lock taskset -c 2,3 python nb_bench.py movie_reviews results.json --timing

DATA_DIR is the unzipped movie_reviews/ directory (pos/ and neg/ subdirectories).
Every experiment uses the ten folds that Pang & Lee (2004) define by file prefix
(cv000-cv099 is fold 1, and so on), so each review is tested exactly once.
"""
import argparse
import json
import re
import sys
import time
from pathlib import Path

import numpy as np
import scipy
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.linear_model import LogisticRegression, LogisticRegressionCV
from sklearn.naive_bayes import BernoulliNB, MultinomialNB

TOKEN = r"[a-z0-9]+"


def tokenize(text):
    return re.findall(TOKEN, text.lower())


def load(data_dir):
    docs, labels, folds = [], [], []
    for label, sub in ((1, "pos"), (0, "neg")):
        for f in sorted((Path(data_dir) / sub).glob("cv*.txt")):
            docs.append(f.read_text(encoding="latin-1"))
            labels.append(label)
            folds.append(int(f.name[2:5]) // 100)
    return docs, np.array(labels), np.array(folds)


class MNB:
    """Multinomial NB from counts, as in SLP3 Fig. B.2, with add-alpha smoothing."""

    def __init__(self, alpha=1.0, binary=False):
        self.alpha, self.binary = alpha, binary

    def fit(self, X, y):
        if self.binary:
            X = (X > 0).astype(np.float64)
        self.classes = np.unique(y)
        counts = np.vstack([np.asarray(X[y == c].sum(axis=0)).ravel() for c in self.classes])
        self.log_prior = np.log(np.array([(y == c).mean() for c in self.classes]))
        sm = counts + self.alpha
        self.log_lik = np.log(sm) - np.log(sm.sum(axis=1, keepdims=True))
        return self

    def joint(self, X):
        if self.binary:
            X = (X > 0).astype(np.float64)
        return np.asarray(X @ self.log_lik.T) + self.log_prior

    def predict_proba(self, X):
        j = self.joint(X)
        j -= j.max(axis=1, keepdims=True)
        p = np.exp(j)
        return p / p.sum(axis=1, keepdims=True)

    def predict(self, X):
        return self.classes[np.argmax(self.joint(X), axis=1)]


def vectorize(train_docs, test_docs, max_features=None):
    v = CountVectorizer(token_pattern=TOKEN, lowercase=True, max_features=max_features)
    return v.fit_transform(train_docs).astype(np.float64), v.transform(test_docs).astype(np.float64), v


def lr_model(Xtr, ytr, seed=0):
    # L2-regularized; C chosen by inner 5-fold CV on the training fold only. The
    # dual liblinear solver is much faster here because features outnumber documents.
    return LogisticRegressionCV(Cs=[0.01, 0.03, 0.1, 0.3, 1, 3, 10, 30, 100], cv=5, solver="liblinear",
                                dual=True, max_iter=5000, scoring="accuracy").fit(Xtr, ytr)


def summarize(acc):
    a = np.array(acc)
    return {"mean": float(a.mean()), "std": float(a.std(ddof=1)) if len(a) > 1 else 0.0,
            "min": float(a.min()), "max": float(a.max()), "folds": [float(x) for x in a]}


def ece(p_pos, y, bins=10):
    conf = np.maximum(p_pos, 1 - p_pos)
    pred = (p_pos >= 0.5).astype(int)
    edges = np.linspace(0.5, 1.0, bins + 1)
    idx = np.clip(np.digitize(conf, edges[1:-1]), 0, bins - 1)
    e = 0.0
    for b in range(bins):
        m = idx == b
        if m.any():
            e += m.mean() * abs((pred[m] == y[m]).mean() - conf[m].mean())
    return float(e)


def exp_models(docs, y, folds):
    """Main comparison on the canonical folds."""
    names = ["mnb", "binary_mnb", "bernoulli_nb", "lr_binary", "lr_counts", "mnb_sklearn"]
    acc = {n: [] for n in names}
    oof = {n: np.zeros(len(y)) for n in ("mnb", "binary_mnb", "lr_binary")}
    chosen_C = []
    agree = []
    for k in range(10):
        tr, te = folds != k, folds == k
        Xtr, Xte, _ = vectorize([docs[i] for i in np.where(tr)[0]], [docs[i] for i in np.where(te)[0]])
        ytr, yte = y[tr], y[te]
        m = MNB(1.0).fit(Xtr, ytr)
        acc["mnb"].append((m.predict(Xte) == yte).mean())
        oof["mnb"][te] = m.predict_proba(Xte)[:, 1]
        sk = MultinomialNB(alpha=1.0).fit(Xtr, ytr)
        acc["mnb_sklearn"].append((sk.predict(Xte) == yte).mean())
        agree.append(float(np.max(np.abs(sk.predict_log_proba(Xte) - np.log(np.maximum(m.predict_proba(Xte), 1e-300))))))
        b = MNB(1.0, binary=True).fit(Xtr, ytr)
        acc["binary_mnb"].append((b.predict(Xte) == yte).mean())
        oof["binary_mnb"][te] = b.predict_proba(Xte)[:, 1]
        be = BernoulliNB(alpha=1.0).fit(Xtr, ytr)
        acc["bernoulli_nb"].append((be.predict(Xte) == yte).mean())
        Btr, Bte = (Xtr > 0).astype(np.float64), (Xte > 0).astype(np.float64)
        lr = lr_model(Btr, ytr)
        chosen_C.append(float(lr.C_[0]))
        acc["lr_binary"].append((lr.predict(Bte) == yte).mean())
        oof["lr_binary"][te] = lr.predict_proba(Bte)[:, 1]
        lrc = lr_model(Xtr, ytr)
        acc["lr_counts"].append((lrc.predict(Xte) == yte).mean())
        print(f"fold {k}: " + " ".join(f"{n}={acc[n][-1]:.3f}" for n in names), file=sys.stderr)
    cal = {}
    for n, p in oof.items():
        conf = np.maximum(p, 1 - p)
        cal[n] = {"ece": ece(p, y), "frac_conf_gt_0_99": float((conf > 0.99).mean()),
                  "frac_conf_gt_0_999999": float((conf > 0.999999).mean()),
                  "median_conf": float(np.median(conf)),
                  "log_loss": float(-np.mean(np.log(np.clip(np.where(y == 1, p, 1 - p), 1e-15, 1)))),
                  "acc_when_conf_gt_0_99": float(((p >= 0.5) == y)[conf > 0.99].mean()) if (conf > 0.99).any() else None}
    return {"accuracy": {n: summarize(a) for n, a in acc.items()}, "lr_chosen_C": chosen_C,
            "max_abs_logproba_diff_vs_sklearn": max(agree), "calibration": cal}


def exp_alpha(docs, y, folds):
    alphas = [0.001, 0.01, 0.03, 0.1, 0.3, 1, 3, 10, 30, 100]
    out = {"alphas": alphas, "mnb": {}, "binary_mnb": {}}
    res = {kind: {a: [] for a in alphas} for kind in ("mnb", "binary_mnb")}
    frac_pos = {kind: {a: [] for a in alphas} for kind in ("mnb", "binary_mnb")}
    for k in range(10):
        tr, te = folds != k, folds == k
        Xtr, Xte, _ = vectorize([docs[i] for i in np.where(tr)[0]], [docs[i] for i in np.where(te)[0]])
        for a in alphas:
            for kind, binary in (("mnb", False), ("binary_mnb", True)):
                pred = MNB(a, binary=binary).fit(Xtr, y[tr]).predict(Xte)
                res[kind][a].append((pred == y[te]).mean())
                frac_pos[kind][a].append(pred.mean())
    for kind in res:
        out[kind] = {str(a): summarize(v) for a, v in res[kind].items()}
    # Share of test reviews labelled positive: heavy smoothing pushes every review to one class.
    out["frac_predicted_positive"] = {kind: {str(a): summarize(v) for a, v in d.items()} for kind, d in frac_pos.items()}
    return out


def exp_vocab(docs, y, folds):
    sizes = [100, 300, 1000, 2000, 3000, 5000, 10000, 20000, None]
    res = {kind: {str(s): [] for s in sizes} for kind in ("mnb", "binary_mnb")}
    vsize = []
    for k in range(10):
        tr, te = folds != k, folds == k
        trd, ted = [docs[i] for i in np.where(tr)[0]], [docs[i] for i in np.where(te)[0]]
        for s in sizes:
            # Vocabulary = the s most frequent training-fold words, chosen inside the fold.
            Xtr, Xte, v = vectorize(trd, ted, max_features=s)
            if s is None:
                vsize.append(len(v.vocabulary_))
            for kind, binary in (("mnb", False), ("binary_mnb", True)):
                m = MNB(1.0, binary=binary).fit(Xtr, y[tr])
                res[kind][str(s)].append((m.predict(Xte) == y[te]).mean())
    return {"sizes": [s if s else "all" for s in sizes], "full_vocab_size_per_fold": vsize,
            **{kind: {kk: summarize(v) for kk, v in d.items()} for kind, d in res.items()}}


def exp_learning_curve(docs, y, folds, seeds=5):
    """Ng & Jordan (2002): accuracy against training-set size, NB vs logistic regression."""
    sizes = [20, 50, 100, 200, 400, 800, 1800]
    res = {kind: {s: [] for s in sizes} for kind in ("binary_mnb", "lr_binary", "mnb")}
    for k in range(10):
        tr_idx, te = np.where(folds != k)[0], folds == k
        for seed in range(seeds):
            rng = np.random.default_rng(1000 * k + seed)
            pos, neg = rng.permutation(tr_idx[y[tr_idx] == 1]), rng.permutation(tr_idx[y[tr_idx] == 0])
            for s in sizes:
                if s == 1800 and seed > 0:
                    continue  # the full training fold is the same for every seed
                sub = np.concatenate([pos[: s // 2], neg[: s // 2]])
                Xtr, Xte, _ = vectorize([docs[i] for i in sub], [docs[i] for i in np.where(te)[0]])
                ytr, yte = y[sub], y[te]
                res["mnb"][s].append((MNB(1.0).fit(Xtr, ytr).predict(Xte) == yte).mean())
                res["binary_mnb"][s].append((MNB(1.0, binary=True).fit(Xtr, ytr).predict(Xte) == yte).mean())
                Btr, Bte = (Xtr > 0).astype(np.float64), (Xte > 0).astype(np.float64)
                res["lr_binary"][s].append((lr_model(Btr, ytr).predict(Bte) == yte).mean())
        print(f"lc fold {k} done", file=sys.stderr)
    return {"sizes": sizes, **{kind: {str(s): summarize(v) for s, v in d.items()} for kind, d in res.items()}}


def exp_timing(docs, y, reps=21):
    X, _, _ = vectorize(docs, docs[:1])
    B = (X > 0).astype(np.float64)
    def t(f):
        ts = []
        for _ in range(reps):
            t0 = time.perf_counter(); f(); ts.append(time.perf_counter() - t0)
        return {"median_ms": 1e3 * float(np.median(ts)), "min_ms": 1e3 * float(np.min(ts)), "max_ms": 1e3 * float(np.max(ts))}
    return {"n_docs": int(X.shape[0]), "n_features": int(X.shape[1]), "nnz": int(X.nnz),
            "mnb_fit_counts": t(lambda: MNB(1.0).fit(X, y)),
            "sklearn_multinomialnb_fit": t(lambda: MultinomialNB(alpha=1.0).fit(X, y)),
            "logreg_liblinear_fit_C1": t(lambda: LogisticRegression(C=1.0, solver="liblinear", dual=True, max_iter=5000).fit(B, y)),
            "logreg_lbfgs_fit_C1": t(lambda: LogisticRegression(C=1.0, solver="lbfgs", max_iter=5000).fit(B, y))}


def corpus_stats(docs, y, folds):
    lens = np.array([len(tokenize(d)) for d in docs])
    X, _, v = vectorize(docs, docs[:1])
    return {"n_docs": len(docs), "n_pos": int(y.sum()), "n_neg": int((1 - y).sum()),
            "tokens_pos": int(lens[y == 1].sum()), "tokens_neg": int(lens[y == 0].sum()),
            "tokens_total": int(lens.sum()), "tokens_per_doc_median": float(np.median(lens)),
            "tokens_per_doc_min": int(lens.min()), "tokens_per_doc_max": int(lens.max()),
            "vocab_size": len(v.vocabulary_), "fold_sizes": [int((folds == k).sum()) for k in range(10)]}


EXPS = {"stats": corpus_stats, "models": exp_models, "alpha": exp_alpha, "vocab": exp_vocab,
        "learning_curve": exp_learning_curve}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("data"); ap.add_argument("out"); ap.add_argument("--only", nargs="*")
    ap.add_argument("--timing", action="store_true", help="run only the fit-time measurement")
    a = ap.parse_args()
    docs, y, folds = load(a.data)
    out = json.loads(Path(a.out).read_text()) if Path(a.out).exists() else {}
    if a.timing:
        out["timing"] = exp_timing(docs, y)
    else:
        for name, f in EXPS.items():
            if a.only and name not in a.only:
                continue
            t0 = time.time()
            out[name] = f(docs, y, folds)
            print(f"{name}: {time.time() - t0:.1f}s", file=sys.stderr)
            save(out, a.out)
    save(out, a.out)


def save(out, path):
    import sklearn
    out["versions"] = {"python": sys.version.split()[0], "numpy": np.__version__, "scipy": scipy.__version__,
                       "scikit-learn": sklearn.__version__}
    Path(path).write_text(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
