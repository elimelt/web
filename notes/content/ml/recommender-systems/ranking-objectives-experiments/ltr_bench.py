"""Pointwise, pairwise and listwise ranking losses on a real learning-to-rank set.

Data: the LambdaRank example shipped in the LightGBM repository
(examples/lambdarank: rank.train, rank.test and their .query files), pinned to
one commit and checked by SHA-256. The train and test files are pooled (251
queries, 3773 documents, 300 features, grades 0-4) and split by query with
5-fold cross-validation, repeated for several seeds.

Scoring functions: a linear model and a one-hidden-layer MLP (32 tanh units),
both trained full-batch with Adam in numpy. Losses: squared error on the grade
(pointwise), RankNet, LambdaRank with |delta NDCG| over the whole list,
LambdaRank with |delta NDCG@10|, and softmax cross-entropy (ListNet top-one).
LightGBM's lambdarank and L2 regression objectives are run as tree baselines.

Usage:
  python ltr_bench.py --cache DIR --seeds 0 1 2 --out results.json
"""

import argparse
import hashlib
import json
import os
import platform
import time
import urllib.request

import numpy as np

COMMIT = "11f15cac26d2a03fe6730626f704bb25309437e0"
BASE = f"https://raw.githubusercontent.com/microsoft/LightGBM/{COMMIT}/examples/lambdarank/"
FILES = {
    "rank.train": "a0c7201c89120879c14a5059e091f441cbf2a29b8aaef363885ccb1a530448df",
    "rank.train.query": "40cb5fef637229311cd30fab13cb7fb633b023e86a87ff04ec55db420143d6af",
    "rank.test": "3b1219ce117a0a36d2f76c02de7e7831c1d79af0d40f5195c03178bbe26c824b",
    "rank.test.query": "36dca82ba3bf99201bac3987b00a8fbf6fe5f563e9fa6d0da90e783710a32df4",
}
N_FEAT = 300
K_EVAL = (1, 3, 5, 10)


# ---------------------------------------------------------------- data
def fetch(cache):
    os.makedirs(cache, exist_ok=True)
    for name, digest in FILES.items():
        path = os.path.join(cache, name)
        if not os.path.exists(path):
            urllib.request.urlretrieve(BASE + name, path)
        with open(path, "rb") as f:
            got = hashlib.sha256(f.read()).hexdigest()
        if got != digest:
            raise SystemExit(f"{name}: sha256 {got} != {digest}")


def parse(cache, split):
    rows, labels = [], []
    with open(os.path.join(cache, f"rank.{split}")) as f:
        for line in f:
            parts = line.split()
            labels.append(int(parts[0]))
            x = np.zeros(N_FEAT)
            for tok in parts[1:]:
                k, v = tok.split(":")
                x[int(k) - 1] = float(v)
            rows.append(x)
    with open(os.path.join(cache, f"rank.{split}.query")) as f:
        sizes = [int(s) for s in f]
    return np.array(rows), np.array(labels), sizes


def load(cache):
    fetch(cache)
    xa, ya, qa = parse(cache, "train")
    xb, yb, qb = parse(cache, "test")
    X = np.vstack([xa, xb])
    y = np.concatenate([ya, yb])
    sizes = qa + qb
    starts = np.concatenate([[0], np.cumsum(sizes)[:-1]])
    queries = [np.arange(s, s + n) for s, n in zip(starts, sizes)]
    return X, y, queries


# ---------------------------------------------------------------- metrics
def gains(y):
    return 2.0 ** y - 1.0


def discount(ranks):
    """ranks are 1-based"""
    return 1.0 / np.log2(ranks + 1.0)


def ndcg_at(y, s, k=None):
    """NDCG@k with gain 2^rel - 1 and log2(rank + 1) discount. None if IDCG = 0."""
    g = gains(np.asarray(y, float))
    order = np.argsort(-np.asarray(s), kind="stable")
    ideal = np.sort(g)[::-1]
    n = len(g) if k is None else min(k, len(g))
    d = discount(np.arange(1, n + 1))
    idcg = float(ideal[:n] @ d)
    if idcg == 0:
        return None
    return float(g[order][:n] @ d) / idcg


# ---------------------------------------------------------------- padded batch
class Batch:
    def __init__(self, y, queries):
        self.Q = len(queries)
        self.M = max(len(q) for q in queries)
        self.idx = np.full((self.Q, self.M), -1)
        for r, q in enumerate(queries):
            self.idx[r, : len(q)] = q
        self.mask = self.idx >= 0
        self.docs = np.concatenate(queries)
        self.Y = np.where(self.mask, y[np.maximum(self.idx, 0)], 0).astype(float)
        self.G = np.where(self.mask, gains(self.Y), 0.0)
        # ideal DCG over the full list and the top 10
        srt = -np.sort(-self.G, axis=1)
        d = discount(np.arange(1, self.M + 1))
        self.idcg = srt @ d
        self.idcg10 = srt[:, :10] @ d[:10]
        # position of each document inside the padded matrix
        self.pos = {}
        self.flat = self.idx[self.mask]
        self.P = (self.Y[:, :, None] > self.Y[:, None, :]) & self.mask[:, :, None] & self.mask[:, None, :]

    def pad(self, s_all):
        return np.where(self.mask, s_all[np.maximum(self.idx, 0)], -np.inf)

    def ranks(self, S):
        order = np.argsort(-S, axis=1, kind="stable")
        r = np.empty_like(order)
        rows = np.arange(self.Q)[:, None]
        r[rows, order] = np.arange(1, self.M + 1)[None, :]
        return r


def loss_grad(kind, B, S):
    """Return (loss, dL/dS) for padded scores S; padded entries get 0 gradient."""
    Sm = np.where(B.mask, S, 0.0)
    if kind == "pointwise":
        n = B.mask.sum()
        r = np.where(B.mask, Sm - B.Y, 0.0)
        return float((r ** 2).sum() / n), 2 * r / n
    if kind == "listnet":
        tot = B.G.sum(axis=1)
        keep = tot > 0
        t = np.where(keep[:, None], B.G / np.where(keep, tot, 1)[:, None], 0)
        z = np.where(B.mask, Sm, -np.inf)
        z = z - z.max(axis=1, keepdims=True)
        e = np.where(B.mask, np.exp(z), 0)
        p = e / e.sum(axis=1, keepdims=True)
        logp = np.where(B.mask, np.log(np.maximum(p, 1e-300)), 0)
        q = keep.sum()
        loss = float(-(t * logp).sum() / q)
        g = np.where(keep[:, None] & B.mask, p - t, 0) / q
        return loss, g
    # pairwise family
    diff = Sm[:, :, None] - Sm[:, None, :]
    P = B.P
    if kind == "ranknet":
        W = np.ones_like(diff)
    else:
        R = B.ranks(np.where(B.mask, S, -np.inf))
        disc = np.where(B.mask, discount(R.astype(float)), 0)
        if kind == "lambdarank10":
            disc = np.where(R <= 10, disc, 0)
            idcg = B.idcg10
        else:
            idcg = B.idcg
        dG = B.G[:, :, None] - B.G[:, None, :]
        dD = disc[:, :, None] - disc[:, None, :]
        W = np.abs(dG * dD) / np.where(idcg > 0, idcg, 1)[:, None, None]
    sig = 1.0 / (1.0 + np.exp(np.clip(diff, -50, 50)))  # sigma(-diff)
    loss = float((np.where(P, W * np.logaddexp(0, -diff), 0)).sum() / B.Q)
    lam = np.where(P, -W * sig, 0)  # dC/ds_i for the pair (i > j)
    g = lam.sum(axis=2) - lam.sum(axis=1)
    return loss, g / B.Q


# ---------------------------------------------------------------- models
class Linear:
    def __init__(self, rng):
        self.params = [rng.normal(0, 0.01, N_FEAT), np.zeros(1)]

    def forward(self, X):
        self.X = X
        return X @ self.params[0] + self.params[1][0]

    def backward(self, g):
        return [self.X.T @ g, np.array([g.sum()])]


class MLP:
    H = 32

    def __init__(self, rng):
        self.params = [
            rng.normal(0, 1 / np.sqrt(N_FEAT), (N_FEAT, self.H)),
            np.zeros(self.H),
            rng.normal(0, 1 / np.sqrt(self.H), self.H),
            np.zeros(1),
        ]

    def forward(self, X):
        W1, b1, w2, b2 = self.params
        self.X = X
        self.h = np.tanh(X @ W1 + b1)
        return self.h @ w2 + b2[0]

    def backward(self, g):
        W1, b1, w2, b2 = self.params
        dh = np.outer(g, w2) * (1 - self.h ** 2)
        return [self.X.T @ dh, dh.sum(0), self.h.T @ g, np.array([g.sum()])]


def mean_ndcg(B, s_all, k):
    S = B.pad(s_all)
    vals = []
    for r in range(B.Q):
        m = B.mask[r]
        v = ndcg_at(B.Y[r][m], S[r][m], k)
        if v is not None:
            vals.append(v)
    return float(np.mean(vals))


def train_nn(arch, kind, X, Btr, Bva, seed, lr, epochs=300, l2=1e-4, every=5):
    rng = np.random.default_rng(seed)
    model = arch(rng)
    m = [np.zeros_like(p) for p in model.params]
    v = [np.zeros_like(p) for p in model.params]
    b1, b2, eps = 0.9, 0.999, 1e-8
    best, best_params, best_ep = -1, None, 0
    Xtr = X[Btr.docs]
    for ep in range(1, epochs + 1):
        s = np.zeros(len(X))
        s[Btr.docs] = model.forward(Xtr)
        _, G = loss_grad(kind, Btr, Btr.pad(s))
        gdoc = G[Btr.mask]  # same order as Btr.flat == Btr.docs
        grads = model.backward(gdoc)
        for i, (p, gp) in enumerate(zip(model.params, grads)):
            gp = gp + l2 * p
            m[i] = b1 * m[i] + (1 - b1) * gp
            v[i] = b2 * v[i] + (1 - b2) * gp * gp
            mh = m[i] / (1 - b1 ** ep)
            vh = v[i] / (1 - b2 ** ep)
            p -= lr * mh / (np.sqrt(vh) + eps)
        if ep % every == 0:
            sv = np.zeros(len(X))
            sv[Bva.docs] = model.forward(X[Bva.docs])
            score = mean_ndcg(Bva, sv, 10)
            if score > best:
                best, best_ep = score, ep
                best_params = [p.copy() for p in model.params]
    model.params = best_params
    return model, best_ep


def predict(model, X):
    return model.forward(X)


# ---------------------------------------------------------------- lambda mass
def lambda_mass(B, s_all):
    """Share of total pair-gradient magnitude on pairs ranked entirely below 10,
    and on pairs touching the top 3, under RankNet and LambdaRank weights."""
    S = B.pad(s_all)
    out = {}
    R = B.ranks(S)
    Sm = np.where(B.mask, S, 0)
    diff = Sm[:, :, None] - Sm[:, None, :]
    sig = 1 / (1 + np.exp(np.clip(diff, -50, 50)))
    disc = np.where(B.mask, discount(R.astype(float)), 0)
    dG = B.G[:, :, None] - B.G[:, None, :]
    dD = disc[:, :, None] - disc[:, None, :]
    Wl = np.abs(dG * dD) / np.where(B.idcg > 0, B.idcg, 1)[:, None, None]
    below = (R[:, :, None] > 10) & (R[:, None, :] > 10)
    top3 = (R[:, :, None] <= 3) | (R[:, None, :] <= 3)
    for name, W in (("ranknet", np.ones_like(diff)), ("lambdarank", Wl)):
        mag = np.where(B.P, W * sig, 0)
        tot = mag.sum()
        out[name] = {
            "share_pairs_below_10": float(mag[below].sum() / tot),
            "share_pairs_touching_top3": float(mag[top3].sum() / tot),
        }
    out["share_of_pairs_below_10"] = float((B.P & below).sum() / B.P.sum())
    out["share_of_pairs_touching_top3"] = float((B.P & top3).sum() / B.P.sum())
    return out


# ---------------------------------------------------------------- main
def run(args):
    import lightgbm as lgb
    import sklearn
    from sklearn.metrics import ndcg_score

    X, y, queries = load(args.cache)
    nq = len(queries)
    results = {
        "data": {
            "source": BASE,
            "queries": nq,
            "documents": int(len(y)),
            "features": N_FEAT,
            "grade_counts": {int(g): int((y == g).sum()) for g in np.unique(y)},
            "queries_all_zero": int(sum(y[q].max() == 0 for q in queries)),
            "docs_per_query_median": float(np.median([len(q) for q in queries])),
        },
        "env": {
            "python": platform.python_version(),
            "numpy": np.__version__,
            "sklearn": sklearn.__version__,
            "lightgbm": lgb.__version__,
            "machine": platform.machine(),
        },
        "config": vars(args),
        "splits": [],
    }
    losses = ["pointwise", "ranknet", "lambdarank", "lambdarank10", "listnet"]
    archs = {"linear": (Linear, args.lr_linear), "mlp": (MLP, args.lr_mlp)}
    t0 = time.time()
    for seed in args.seeds:
        rng = np.random.default_rng(1000 + seed)
        perm = rng.permutation(nq)
        folds = np.array_split(perm, 5)
        for f in range(5):
            if args.folds is not None and f not in args.folds:
                continue
            test_q = folds[f]
            rest = np.concatenate([folds[j] for j in range(5) if j != f])
            rest = rng.permutation(rest)
            nva = len(rest) // 5
            va_q, tr_q = rest[:nva], rest[nva:]
            tr_docs = np.concatenate([queries[i] for i in tr_q])
            mu = X[tr_docs].mean(0)
            sd = X[tr_docs].std(0)
            sd[sd == 0] = 1
            Xs = (X - mu) / sd
            Btr = Batch(y, [queries[i] for i in tr_q])
            Bva = Batch(y, [queries[i] for i in va_q])
            Bte = Batch(y, [queries[i] for i in test_q])
            split = {"seed": seed, "fold": f, "n_test_queries": len(test_q), "models": {}}

            def evaluate(s_all):
                rec = {f"ndcg@{k}": mean_ndcg(Bte, s_all, k) for k in K_EVAL}
                rec["ndcg"] = mean_ndcg(Bte, s_all, None)
                # independent check with sklearn on queries with IDCG > 0
                vals = []
                for i in test_q:
                    q = queries[i]
                    if y[q].max() == 0 or len(q) < 2:
                        continue
                    vals.append(ndcg_score([gains(y[q].astype(float))], [s_all[q]], k=10))
                rec["sklearn_ndcg@10"] = float(np.mean(vals))
                return rec

            # random scores: expectation over 200 draws
            rr = np.random.default_rng(seed * 10 + f)
            rand = [mean_ndcg(Bte, rr.random(len(y)), 10) for _ in range(200)]
            split["models"]["random"] = {"ndcg@10": float(np.mean(rand))}
            ideal = y.astype(float) + 1e-6 * rr.random(len(y))
            split["models"]["ideal"] = {"ndcg@10": mean_ndcg(Bte, ideal, 10)}

            for aname, (arch, lr) in archs.items():
                for kind in losses:
                    ts = time.time()
                    model, ep = train_nn(arch, kind, Xs, Btr, Bva, seed * 100 + f, lr, args.epochs)
                    s_all = predict(model, Xs)
                    rec = evaluate(s_all)
                    rec["best_epoch"] = ep
                    rec["seconds"] = round(time.time() - ts, 2)
                    if aname == "linear" and kind in ("ranknet", "lambdarank"):
                        rec["lambda_mass_test"] = lambda_mass(Bte, s_all)
                    split["models"][f"{aname}/{kind}"] = rec

            # LightGBM baselines on raw features
            def grp(qs):
                return [len(queries[i]) for i in qs]

            Xtr = np.vstack([X[queries[i]] for i in tr_q])
            ytr = np.concatenate([y[queries[i]] for i in tr_q])
            Xva = np.vstack([X[queries[i]] for i in va_q])
            yva = np.concatenate([y[queries[i]] for i in va_q])
            common = dict(n_estimators=2000, learning_rate=0.05, num_leaves=15,
                          min_child_samples=10, n_jobs=1, force_col_wise=True, random_state=seed * 100 + f,
                          verbose=-1, subsample=0.8, subsample_freq=1, colsample_bytree=0.8)
            for name, est, fit_kw in (
                ("lgbm/lambdarank", lgb.LGBMRanker(objective="lambdarank", **common),
                 dict(group=grp(tr_q), eval_group=[grp(va_q)], eval_at=[10], eval_metric="ndcg")),
                ("lgbm/l2", lgb.LGBMRegressor(objective="regression", **common), {}),
            ):
                ts = time.time()
                est.fit(Xtr, ytr, eval_X=(Xva,), eval_y=(yva,),
                        callbacks=[lgb.early_stopping(100, verbose=False)], **fit_kw)
                s_all = est.predict(X)
                rec = evaluate(s_all)
                rec["best_iteration"] = int(est.best_iteration_)
                rec["seconds"] = round(time.time() - ts, 2)
                split["models"][name] = rec
            results["splits"].append(split)
            print(f"seed {seed} fold {f} done at {time.time() - t0:.0f}s", flush=True)
            for k, v in split["models"].items():
                print(f"  {k:22s} ndcg@10 {v['ndcg@10']:.4f} {v.get('seconds', 0)}s ep {v.get('best_epoch', v.get('best_iteration'))}", flush=True)
    results["total_seconds"] = round(time.time() - t0, 1)
    with open(args.out, "w") as f:
        json.dump(results, f, indent=1)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", required=True)
    ap.add_argument("--seeds", type=int, nargs="+", default=[0, 1, 2])
    ap.add_argument("--folds", type=int, nargs="+", default=None)
    ap.add_argument("--epochs", type=int, default=300)
    ap.add_argument("--lr-linear", type=float, default=0.01)
    ap.add_argument("--lr-mlp", type=float, default=0.003)
    ap.add_argument("--out", default="results.json")
    run(ap.parse_args())
