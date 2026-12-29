"""goodbooks-10k (commit 6dd165b), two ways of holding ratings back, two kinds of model."""
import numpy as np
import scipy.sparse as sp
import torch

from item_weights import fit

NU, NI = 53424, 10000


def load(path):
    a = np.loadtxt(path, delimiter=",", skiprows=1, dtype=np.int32)
    return a[:, 0] - 1, a[:, 1] - 1, a[:, 2]


def last_liked(u, r, rows):
    """Row number of each reader's last rating of 4 or 5 among `rows`; -1 without two of them.

    ratings.csv is in time order for each reader, says the data set's README.
    """
    like = rows[r[rows] >= 4]
    last = np.full(NU, -1)
    last[u[like]] = like
    last[np.bincount(u[like], minlength=NU) < 2] = -1
    return last


def csr(u, i, v):
    return sp.csr_matrix((np.asarray(v, np.float32), (u, i)), shape=(NU, NI))


# ---------- fitted to the filled cells: r ~ mu + b_u + b_i + x_u . y_i ----------
def half_step(M, F, off, lam, power):
    """For each row of M solve ridge regression on [1, F]; returns bias and factors.

    The penalty is 5 on the bias and lam * n**power on the factors, n the ratings in the row.
    """
    n = np.diff(M.indptr)
    k = F.shape[1] + 1
    X = torch.cat([torch.ones(len(F), 1), F], 1)
    out = torch.zeros(M.shape[0], k)
    order = np.argsort(n)
    order = order[n[order] > 0]
    s = 0
    while s < len(order):
        # rows of similar length, padded to the longest
        e = s + 1
        while e < len(order) and n[order[e]] * (e - s + 1) <= 400_000 and e - s < 2048:
            e += 1
        q = order[s:e]
        L = n[q[-1]]
        pos = M.indptr[q][:, None] + np.arange(L)
        mask = np.arange(L) < n[q][:, None]
        pos = np.where(mask, pos, 0)
        idx = torch.from_numpy(M.indices[pos].astype(np.int64))
        m = torch.from_numpy(mask.astype(np.float32))
        A = X[idx] * m[:, :, None]
        b = (torch.from_numpy(M.data[pos]) - off[idx]) * m
        G = A.transpose(1, 2) @ A
        pen = torch.from_numpy((lam * n[q].astype(np.float64) ** power).astype(np.float32))
        eye = torch.eye(k)
        eye[0, 0] = 0
        G += eye[None] * pen[:, None, None]
        G[:, 0, 0] += 5
        out[torch.from_numpy(q.copy())] = torch.linalg.solve(G, (A.transpose(1, 2) @ b[:, :, None]))[:, :, 0]
        s = e
    return out[:, 0], out[:, 1:]


def star_model(u, i, r, k, lam, power, sweeps, seed, watch=None):
    """Alternating least squares on the filled cells. k = 0 leaves the two averages."""
    mu = float(r.mean())
    R = csr(u, i, r - mu)
    Rt = R.T.tocsr()
    g = torch.Generator().manual_seed(seed)
    y = torch.randn(NI, k, generator=g) * 0.1
    bi = torch.from_numpy(np.asarray(R.sum(0)).ravel() / (np.bincount(i, minlength=NI) + 5)).float()
    for t in range(sweeps):
        bu, x = half_step(R, y, bi, lam, power)
        bi, y = half_step(Rt, x, bu, lam, power)
        if watch:
            watch(t, (mu, bu, bi, x, y))
    return mu, bu, bi, x, y


def predict(m, u, i, chunk=500_000):
    mu, bu, bi, x, y = m
    out = []
    for c in range(0, len(u), chunk):
        a, b = torch.from_numpy(u[c:c + chunk]).long(), torch.from_numpy(i[c:c + chunk]).long()
        out.append(mu + bu[a] + bi[b] + (x[a] * y[b]).sum(1))
    return torch.cat(out).numpy()


def rmse(p, r):
    return float(np.sqrt(np.mean((np.clip(p, 1, 5) - r) ** 2)))


# ---------- fitted to every cell ----------
def ease(X, lam):
    return fit(X, lam).astype(np.float32)


def cosine(X, keep):
    """Book-to-book cosine of who liked them; each book keeps its nearest `keep`."""
    C = (X.T @ X).toarray().astype(np.float32)
    d = 1 / np.sqrt(np.maximum(np.diag(C), 1))
    C *= d[:, None] * d[None, :]
    np.fill_diagonal(C, 0)
    th = np.partition(C, -keep, axis=1)[:, -keep][:, None]
    C[C < th] = 0
    return C


def ials(X, k, reg, alpha, sweeps, seed):
    """Hu, Koren and Volinsky: ones and zeros, a one counting alpha times (implicit 0.7.3: no 1 added)."""
    from implicit.cpu.als import AlternatingLeastSquares
    m = AlternatingLeastSquares(factors=k, regularization=reg, alpha=alpha, iterations=sweeps,
                                random_state=seed, num_threads=2)
    m.fit(X.astype(np.float32), show_progress=False)
    return np.array(m.user_factors), np.array(m.item_factors)


def best_star_setting():
    """The setting with the smallest validation error in results/tune-stars.jsonl."""
    import json, pathlib
    t = [json.loads(l) for l in (pathlib.Path(__file__).parent / "results/tune-stars.jsonl").open()]
    b = min((a for a in t if a["k"]), key=lambda a: min(a["rmse"]))
    return b["k"], b["lam"], b["power"]


# ---------- the second measure ----------
def places(score, users, seen, target, chunk=2000, top=None):
    """Place (0 = first) of each reader's hidden book among all books they haven't rated.

    `score(users)` gives a dense block of scores. Ties count as half.
    `top` also returns the first that many books of every reader.
    """
    out, lists = [], []
    for c in range(0, len(users), chunk):
        us = users[c:c + chunk]
        S = np.array(score(us), dtype=np.float32)
        S[seen[us].nonzero()] = -np.inf
        h = S[np.arange(len(us)), target[us]][:, None]
        out.append((S > h).sum(1) + ((S == h).sum(1) - 1) / 2)
        if top:
            t = np.argpartition(-S, top, 1)[:, :top]
            o = np.argsort(-np.take_along_axis(S, t, 1), 1)
            lists.append(np.take_along_axis(t, o, 1))
    out = np.concatenate(out)
    return (out, np.concatenate(lists)) if top else out
