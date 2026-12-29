"""How much a uniformly drawn negative teaches a BPR model, on goodbooks-10k.

Interaction = the reader rated the book at all; the stars are not used. 20,000
readers with at least 20 books, a random fifth of each reader's books held out.
Model: x_ui = b_i + p_u . q_i with 32 factors, BPR loss, minibatch Adagrad,
one uniform negative per training pair per epoch.

After each epoch the script draws 200,000 (reader, read book, uniform unread
book) triples and records the push, sigma(-(x_ui - x_uj)), of each. "Unread"
means not in the training part, as a real system would see it, so some are
held-out books the reader did read.

Usage: python bpr_pushes.py --data DIR --out bpr.json
bpr-pushes.json is that output without the 400 drawings, which
pick_hundred.py reads.
DIR holds ratings.csv and books.csv of zygmuntz/goodbooks-10k at 6dd165b.
"""

import argparse
import json

import numpy as np
import pandas as pd
import torch

ap = argparse.ArgumentParser()
ap.add_argument("--data", required=True)
ap.add_argument("--out", default="bpr.json")
ap.add_argument("--seeds", type=int, nargs="+", default=[0, 1, 2])
ap.add_argument("--epochs", type=int, default=20)
ap.add_argument("--readers", type=int, default=20000)
args = ap.parse_args()
torch.set_num_threads(2)

R = pd.read_csv(f"{args.data}/ratings.csv", usecols=["user_id", "book_id"]).drop_duplicates()
books = pd.read_csv(f"{args.data}/books.csv", usecols=["book_id", "title"]).set_index("book_id").title
N = 10000
F = 32


def half_count(w):
    """Smallest share of the draws that carries half of the total push."""
    s = np.sort(w)[::-1]
    return float((np.searchsorted(np.cumsum(s), s.sum() / 2) + 1) / len(s))


def run(seed):
    rng = np.random.default_rng(seed)
    torch.manual_seed(seed)
    sizes = R.groupby("user_id").size()
    chosen = rng.choice(sizes[sizes >= 20].index.to_numpy(), args.readers, replace=False)
    d = R[R.user_id.isin(chosen)]
    u = d.user_id.astype("category").cat.codes.to_numpy().astype(np.int64)
    i = d.book_id.to_numpy().astype(np.int64) - 1
    U = args.readers
    # hold out a random fifth of each reader's books
    order = np.lexsort((rng.random(len(u)), u))
    u, i = u[order], i[order]
    start = np.concatenate([[0], np.cumsum(np.bincount(u, minlength=U))[:-1]])
    n_u = np.bincount(u, minlength=U)
    held = (np.arange(len(u)) - start[u]) < np.round(0.2 * n_u[u])
    seen = np.zeros((U, N), bool)
    seen[u[~held], i[~held]] = True
    later = np.zeros((U, N), bool)
    later[u[held], i[held]] = True
    tu, ti = u[~held], i[~held]

    def negatives(us):
        j = rng.integers(0, N, len(us))
        while True:
            bad = seen[us, j]
            if not bad.any():
                return j
            j[bad] = rng.integers(0, N, int(bad.sum()))

    P = torch.randn(U, F) * 0.05
    Q = torch.randn(N, F) * 0.05
    B = torch.zeros(N)
    aP, aQ, aB = (torch.full_like(x, 1e-6) for x in (P, Q, B))
    lr, reg = 0.05, 0.01

    def step(param, acc, idx, grad):
        """Adagrad on the touched rows, gradients of repeated rows averaged."""
        g = torch.zeros_like(param).index_add_(0, idx, grad)
        c = torch.zeros(len(param)).index_add_(0, idx, torch.ones(len(idx)))
        t = c.nonzero()[:, 0]
        g = g[t] / (c[t][:, None] if g.dim() == 2 else c[t])
        acc[t] += g * g
        param[t] -= lr * g / acc[t].sqrt()

    def score(us, js):
        return (B[js] + (P[us] * Q[js]).sum(1)).numpy()

    def measure():
        pick = rng.integers(0, len(tu), 200000)
        us, it = tu[pick], ti[pick]
        j = negatives(us)
        gap = score(torch.from_numpy(us), torch.from_numpy(it)) - score(torch.from_numpy(us), torch.from_numpy(j))
        w = 1 / (1 + np.exp(gap))
        # hold-out quality: how often a held-out book beats a random unread one
        hu, hi = u[held], i[held]
        hj = negatives(hu)
        ok = ~later[hu, hj]
        auc = (score(torch.from_numpy(hu), torch.from_numpy(hi)) > score(torch.from_numpy(hu), torch.from_numpy(hj)))[ok].mean()
        o = np.argsort(-w)
        lat = later[us, j][o]
        return {
            "mean_push": float(w.mean()), "median_push": float(np.median(w)),
            "share_carrying_half": half_count(w), "share_below_0.05": float((w < 0.05).mean()),
            "later_read_all": float(lat.mean()), "later_read_top1pct": float(lat[:2000].mean()),
            "later_read_bottom_half": float(lat[100000:].mean()), "heldout_auc": float(auc),
        }

    log = [dict(epoch=0, **measure())]
    for ep in range(1, args.epochs + 1):
        perm = rng.permutation(len(tu))
        neg = negatives(tu)
        for a in range(0, len(perm), 20000):
            b = perm[a : a + 20000]
            us, it, jt = (torch.from_numpy(x[b]) for x in (tu, ti, neg))
            p, qi, qj = P[us], Q[it], Q[jt]
            w = torch.sigmoid(-(B[it] - B[jt] + (p * (qi - qj)).sum(1)))
            gp = -w[:, None] * (qi - qj) + reg * p
            both = torch.cat([it, jt])
            gq = torch.cat([-w[:, None] * p + reg * qi, w[:, None] * p + reg * qj])
            gb = torch.cat([-w, w])
            step(P, aP, us, gp)
            step(Q, aQ, both, gq)
            step(B, aB, both, gb)
        if ep in (1, 2, 5, 10, 15, 20, args.epochs):
            log.append(dict(epoch=ep, **measure()))
            print(seed, log[-1], flush=True)

    # hardest books: the reader's top 100 unread books, how many were read later
    us = rng.choice(U, min(U, 4000), replace=False)
    S = (B[None] + P[torch.from_numpy(us)] @ Q.T).numpy()
    S[seen[us]] = -np.inf
    top = np.argpartition(-S, 100, axis=1)[:, :100]
    hard = float(np.take_along_axis(later[us], top, 1).mean())
    base = float(later[us].sum() / (~seen[us]).sum())
    out = {"seed": seed, "train_pairs": int(len(tu)), "log": log,
           "later_read_top100_unread": hard, "later_read_any_unread": base}

    # drawings: one reader, one read book, 100 uniform unread books
    if seed == 0:
        draws = []
        for x in rng.choice(U, min(U, 400), replace=False):
            mine = np.flatnonzero(seen[x])
            it = int(rng.choice(mine))
            pool = np.flatnonzero(~seen[x])
            js = rng.choice(pool, 100, replace=False)
            sc = score(torch.full((100,), int(x)), torch.from_numpy(js))
            si = score(torch.tensor([int(x)]), torch.tensor([it]))[0]
            w = 1 / (1 + np.exp(si - sc))
            o = np.argsort(-w)
            fav = np.argsort(-score(torch.full((len(mine),), int(x)), torch.from_numpy(mine)))[:8]
            draws.append({"read": len(mine), "book": books[it + 1], "push": [round(float(v), 4) for v in w[o]],
                          "titles": [books[int(b) + 1] for b in js[o][:12]],
                          "later": [k for k, b in enumerate(js[o]) if later[x, b]],
                          "others": [books[int(b) + 1] for b in mine[fav]]})
        out["draws"] = draws
        out["draws_half_count"] = [int(round(100 * half_count(np.array(d["push"])))) for d in draws]
    return out


res = [run(s) for s in args.seeds]
json.dump(res, open(args.out, "w"))
for r in res:
    print(r["seed"], r["log"][-1], r["later_read_top100_unread"], r["later_read_any_unread"])
