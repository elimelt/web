"""What each source finds on its own, with no ranker: is it recency, or
book-to-book likeness, that makes the second source better than long-term taste?

Same readers and hidden books as pipeline.py. "halved" means that a liked book
counts half as much as the one two later. For ALS that weights the confidence of
each like when the reader's vector is solved for; the item vectors stay.

Usage: python sources.py RATINGS_CSV WORK_DIR RESULTS_DIR
Needs WORK_DIR/{als0,als1,als2}.npz, ease_B.npy and K100.npy from pipeline.py.
"""
import json, os, sys
import numpy as np
import scipy.sparse as sp
import common

RATINGS, WORK, OUT = sys.argv[1:4]
ALPHA, REG, HALF = 5.0, 0.1, 2.0
train, seen, held = common.load(RATINGS)
ev = common.eval_users(held, 10000, seed=1)
nu, ni = train.shape
a = np.loadtxt(RATINGS, delimiter=",", skiprows=1, dtype=np.int32)
a = a[a[:, 2] >= 4]
a = a[np.argsort(a[:, 0], kind="stable")]
s = np.searchsorted(a[:, 0] - 1, ev)
e = np.searchsorted(a[:, 0] - 1, ev, side="right")
likes = [a[i:j - 1, 1] - 1 for i, j in zip(s, e)]  # in time order, the hidden one left out
del a
decay = lambda n: 0.5 ** (np.arange(n)[::-1] / HALF)


def rows(weight):
    r = np.repeat(np.arange(len(ev)), [len(x) for x in likes])
    w = np.concatenate([weight(len(x)) for x in likes]).astype(np.float32)
    return sp.csr_matrix((w, (r, np.concatenate(likes))), shape=(len(ev), ni))


def solve(V, weight):
    """Reader vectors of implicit ALS, given the item vectors."""
    G = V.T @ V + REG * np.eye(V.shape[1])
    out = np.empty((len(ev), V.shape[1]), np.float32)
    for q, x in enumerate(likes):
        Y, c = V[x].astype(np.float64), ALPHA * weight(len(x))
        out[q] = np.linalg.solve(G + (Y * c[:, None]).T @ Y, Y.T @ (1 + c))
    return out


def measure(score):
    """Share of readers whose hidden book is in the best 200, and in the best ten."""
    hit = np.zeros(2)
    for c in range(0, len(ev), 500):
        x = ev[c:c + 500]
        S = score(slice(c, c + 500)).astype(np.float32)
        S[seen[x].nonzero()] = -np.inf
        above = (S > S[np.arange(len(x)), held[x]][:, None]).sum(1)
        hit += [(above < 200).sum(), (above < 10).sum()]
    return [round(float(h) / len(ev), 4) for h in hit]


flat, halved = rows(np.ones), rows(decay)
res = {}


def note(name, score):
    res[name] = measure(score)
    print(name, res[name], flush=True)


tops = []
for seed in range(3):
    V = np.load(os.path.join(WORK, f"als{seed}.npz"))["V"]
    U = solve(V, np.ones)
    note(f"als {seed}", lambda q: U[q] @ V.T)
    tops.append(np.median([(lambda S: S[np.setdiff1d(np.arange(ni), seen[x].indices)].max())(U[q] @ V.T)
                           for q, x in enumerate(ev[:2000])]))
    U = solve(V, decay)
    note(f"als halved {seed}", lambda q: U[q] @ V.T)
B, K = np.load(os.path.join(WORK, "ease_B.npy"), mmap_mode="r"), sp.csr_matrix(np.load(os.path.join(WORK, "K100.npy")))
note("neighbours", lambda q: (flat[q] @ K).toarray())
note("neighbours halved", lambda q: (halved[q] @ K).toarray())
note("ease", lambda q: np.asarray(flat[q] @ B))
note("ease halved", lambda q: np.asarray(halved[q] @ B))
res["median highest als score of an unread book"] = [round(float(t), 3) for t in tops]
print(tops)
json.dump(res, open(os.path.join(OUT, "sources.json"), "w"), indent=1)
