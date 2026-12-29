"""goodbooks-10k as reading histories, with each reader's last liked book held out.

A liked book has four or five stars. ratings.csv lists ratings in time order
(the dataset's README says so; it has no time stamps). Everything a method may
learn from leaves out the last liked book of every reader. Books a reader has
rated, whatever the stars, are never recommended; that includes a few disliked
ones rated after the held-out book, see `later` in measure.py.
"""
import os
import re

import numpy as np
import pandas as pd
import scipy.sparse as sp

ROOT = os.environ.get("GOODBOOKS", "/home/claude/data/goodbooks")
BOOKS = 10_000
# one writer, two spellings that no rule would join (found by listing every
# pair of authors with the same last name and first initial)
SAME = {"Victoria Schwab": "V.E. Schwab", "Iain M. Banks": "Iain Banks", "Thomas E. Sniegoski": "Tom Sniegoski"}


class Data:
    def __init__(self):
        a = pd.read_csv(f"{ROOT}/ratings.csv", dtype=np.int32).to_numpy()
        u, i, r = a[:, 0] - 1, a[:, 1] - 1, a[:, 2]
        self.readers = int(u.max()) + 1
        liked = np.nonzero(r >= 4)[0]
        order = liked[np.argsort(u[liked], kind="stable")]
        self.u, self.i, self.row = u[order], i[order], order
        self.start = np.searchsorted(self.u, np.arange(self.readers + 1))
        n = np.diff(self.start)
        self.ok = n >= 2
        last = self.start[1:] - 1
        self.held = np.where(self.ok, self.i[np.maximum(last, 0)], -1)
        self.held_row = np.where(self.ok, self.row[np.maximum(last, 0)], -1)
        keep = np.ones(len(self.u), bool)
        keep[last[self.ok]] = False
        ones = np.ones(keep.sum(), np.float32)
        self.likes = sp.csr_matrix((ones, (self.u[keep], self.i[keep])), shape=(self.readers, BOOKS))
        assert self.likes.data.max() == 1, "a reader rated a book twice"
        rated = np.ones(len(u), bool)
        rated[self.held_row[self.ok]] = False
        self.rated = sp.csr_matrix((np.ones(rated.sum(), np.float32), (u[rated], i[rated])), shape=(self.readers, BOOKS))
        self.ratings = (u, i, r)

    def history(self, x):
        """The liked books of reader x before the held-out one, oldest first."""
        return self.i[self.start[x] : self.start[x + 1] - 1]

    def split(self, n=10_000, seed=1):
        """Two disjoint sets of readers: one to report on, one to choose settings on."""
        rng = np.random.default_rng(seed)
        everyone = np.nonzero(self.ok)[0]
        test = np.sort(rng.choice(everyone, n, replace=False))
        rest = np.setdiff1d(everyone, test)
        return test, np.sort(rng.choice(rest, n, replace=False))


def titles():
    b = pd.read_csv(f"{ROOT}/books.csv").sort_values("book_id")
    first = b.authors.str.split(",").str[0].map(lambda s: " ".join(s.split()))
    author = first.map(lambda s: SAME.get(s, s))
    series = b.title.map(lambda t: (re.search(r"\((.+?),? #", t) or [None, None])[1])
    return b.title.to_numpy(), author.to_numpy(), series.to_numpy(object)


def votes(likes, trust, books=None, k=100):
    """Rows of nearest(alike(likes, trust), k) as a sparse matrix, for some or all books."""
    books = np.arange(likes.shape[1]) if books is None else np.asarray(books)
    fans = np.maximum(np.asarray(likes.sum(0)).ravel(), 1)
    by_book, trusted = likes.T.tocsr(), (sp.diags(trust) @ likes).tocsr()
    rows = []
    for c in range(0, len(books), 500):
        b = books[c : c + 500]
        both = (by_book[b] @ trusted).toarray()
        both[np.arange(len(b)), b] = 0
        both /= np.sqrt(np.outer(fans[b], fans))
        least = -np.partition(-both, k - 1, axis=1)[:, k - 1]
        both[both < least[:, None]] = 0
        rows.append(sp.csr_matrix(both.astype(np.float32)))
    return sp.vstack(rows).tocsr()


def ranks(scores, d, users):
    """Place of each reader's held-out book, 1 is best; ties count half."""
    if sp.issparse(scores):
        return sparse_ranks(scores, d, users)
    s = np.array(scores, np.float32)
    s[d.rated[users].nonzero()] = -np.inf
    h = s[np.arange(len(users)), d.held[users]][:, None]
    return 1 + (s > h).sum(1) + ((s == h).sum(1) - 1) / 2


def sparse_ranks(scores, d, users):
    """The same when most scores are zero: a book nobody votes for ties with all such books."""
    s = scores.tocsr()
    out = np.empty(len(users))
    mark = np.zeros(s.shape[1], bool)
    for q, x in enumerate(users):
        rated = d.rated.indices[d.rated.indptr[x] : d.rated.indptr[x + 1]]
        j, v = s.indices[s.indptr[q] : s.indptr[q + 1]], s.data[s.indptr[q] : s.indptr[q + 1]]
        mark[rated] = True
        free = ~mark[j]
        mark[rated] = False
        j, v = j[free], v[free]
        at = np.nonzero(j == d.held[x])[0]
        h = v[at[0]] if len(at) else 0.0
        if h > 0:
            out[q] = 1 + (v > h).sum() + ((v == h).sum() - 1) / 2
        else:
            zeros = s.shape[1] - len(rated) - (v > 0).sum()
            out[q] = 1 + (v > 0).sum() + (zeros - 1) / 2
    return out
