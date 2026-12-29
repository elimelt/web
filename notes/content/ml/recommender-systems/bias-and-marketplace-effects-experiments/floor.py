"""What does it cost to promise every book some readers?

100 most-liked books of goodbooks-10k, 200 readers, 10 slots each; three draws of readers. Scores
come from EASE (ridge item-item model) trained on everybody else. Each reader
has at least 20 likes among the 100; a random fifth is hidden and used as
the check. Books a reader is known to have liked are never recommended.

  top 10     each reader's ten best scores
  floor f    the assignment with the largest total score in which every book
             gets at least f readers (a linear programme, solved exactly)
  FairRec    Patro et al. 2020, Algorithm 1 and 2, with copies = m k / n = 20;
             leaving out known books can break its guarantee for a few

  python floor.py ratings.csv results-floor.json
"""
import json
import sys

import numpy as np
import scipy.sparse as sp
from scipy.optimize import linprog

M, N, K = 200, 100, 10
FLOORS = [1, 5, 10, 15, 20]


def load(path):
    a = np.loadtxt(path, delimiter=",", skiprows=1, dtype=np.int32)
    a = a[a[:, 2] >= 4]
    top = np.argsort(-np.bincount(a[:, 1]), kind="stable")[:N]
    col = np.full(a[:, 1].max() + 1, -1)
    col[top] = np.arange(N)
    a = a[col[a[:, 1]] >= 0]
    X = sp.csr_matrix((np.ones(len(a), np.float32), (a[:, 0], col[a[:, 1]])))
    X.data[:] = 1
    return X


def scores(X, rng):
    likes = np.asarray(X.sum(1)).ravel()
    who = rng.choice(np.nonzero(likes >= 20)[0], M, replace=False)
    rest = np.setdiff1d(np.arange(X.shape[0]), who)
    G = (X[rest].T @ X[rest]).toarray().astype(float)
    P = np.linalg.inv(G + 200 * np.eye(N))
    B = -P / np.diag(P)
    np.fill_diagonal(B, 0)
    full = X[who].toarray() > 0
    hidden = full & (rng.random(full.shape) < 0.2)
    seen = full & ~hidden
    return seen.astype(float) @ B, seen, hidden


def top10(S, seen):
    A = np.zeros(S.shape, bool)
    best = np.argsort(-np.where(seen, -np.inf, S), 1)[:, :K]
    np.put_along_axis(A, best, True, 1)
    return A


def with_floor(S, seen, f):
    n = M * N
    rows = np.repeat(np.arange(M), N)
    cols = np.tile(np.arange(N), M)
    slots = sp.csr_matrix((np.ones(n), (rows, np.arange(n))))
    books = sp.csr_matrix((np.ones(n), (cols, np.arange(n))))
    ub = np.where(seen, 0, 1).ravel()
    r = linprog(-S.ravel(), A_eq=slots, b_eq=np.full(M, K), A_ub=-books, b_ub=np.full(N, -f),
                bounds=np.column_stack([np.zeros(n), ub]), method="highs")
    assert r.status == 0, r.message
    A = r.x.reshape(M, N)
    assert np.abs(A - A.round()).max() < 1e-6
    return A.round().astype(bool)


def fairrec(S, seen, order):
    A = np.zeros(S.shape, bool)
    rank = np.argsort(-S, 1)
    ok = ~seen

    def rounds(stock, order):
        """Round robin; stops at the first reader with nothing left to take."""
        while True:
            for pos, u in enumerate(order):
                if A[u].sum() == K:
                    return pos
                j = next((j for j in rank[u] if ok[u, j] and not A[u, j] and stock[j] > 0), None)
                if j is None:
                    return pos
                A[u, j] = True
                stock[j] -= 1

    at = rounds(np.full(N, M * K // N), order)
    order = np.roll(order, -at)
    while (A.sum(1) < K).any():
        for u in order:
            if A[u].sum() < K:
                j = next(j for j in rank[u] if ok[u, j] and not A[u, j])
                A[u, j] = True
    return A


if __name__ == "__main__":
    X = load(sys.argv[1])
    out = []
    for seed in range(3):
        rng = np.random.default_rng(seed)
        S, seen, hidden = scores(X, rng)
        plans = {"top 10": top10(S, seen)}
        for f in FLOORS:
            plans[f"floor {f}"] = with_floor(S, seen, f)
        plans["FairRec"] = fairrec(S, seen, rng.permutation(M))
        base = plans["top 10"]
        for name, A in plans.items():
            e = np.sort(A.sum(0))[::-1]
            row = {"seed": seed, "plan": name, "score": float(S[A].sum() / S[base].sum()),
                   "hits": int((A & hidden).sum()), "hits_top10": int((base & hidden).sum()),
                   "none": int((e == 0).sum()), "under20": int((e < 20).sum()), "least": int(e.min()),
                   "top50_share": float(e[:50].sum() / e.sum()), "changed": float((base & ~A).sum() / base.sum()),
                   "exposure": e.tolist()}
            out.append(row)
            print({k: v for k, v in row.items() if k != "exposure"}, flush=True)
    json.dump(out, open(sys.argv[2], "w"))
