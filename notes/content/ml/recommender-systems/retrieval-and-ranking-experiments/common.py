"""Shared data loading for the retrieval-and-ranking experiments (goodbooks-10k)."""
import numpy as np
import scipy.sparse as sp


def load(ratings_csv):
    """Return (train CSR of positives, seen CSR of all training ratings, heldout item per user).

    Positives are ratings >= 4. ratings.csv is in time order (dataset README), so the
    last positive of each user in file order is held out. Users with fewer than two
    positives are dropped from evaluation (they keep no training positive).
    """
    a = np.loadtxt(ratings_csv, delimiter=",", skiprows=1, dtype=np.int32)
    u, i, r = a[:, 0] - 1, a[:, 1] - 1, a[:, 2]
    n_users, n_items = int(u.max()) + 1, int(i.max()) + 1
    pos = np.nonzero(r >= 4)[0]
    # last positive per user in file order
    last = np.full(n_users, -1, dtype=np.int64)
    last[u[pos]] = pos  # later rows overwrite earlier ones
    npos = np.bincount(u[pos], minlength=n_users)
    heldout = np.full(n_users, -1, dtype=np.int64)
    ok = (last >= 0) & (npos >= 2)
    heldout[ok] = i[last[ok]]
    keep = np.ones(len(u), dtype=bool)
    keep[last[ok]] = False  # drop the held-out rating itself from every training view
    tr_pos = keep & (r >= 4)
    train = sp.csr_matrix((np.ones(tr_pos.sum(), np.float32), (u[tr_pos], i[tr_pos])),
                          shape=(n_users, n_items))
    seen = sp.csr_matrix((np.ones(keep.sum(), np.float32), (u[keep], i[keep])),
                         shape=(n_users, n_items))
    train.sum_duplicates(); seen.sum_duplicates()
    train.data[:] = 1; seen.data[:] = 1
    return train, seen, heldout


def eval_users(heldout, n, seed=0):
    rng = np.random.default_rng(seed)
    cand = np.nonzero(heldout >= 0)[0]
    return np.sort(rng.choice(cand, size=min(n, len(cand)), replace=False))
