"""Two questions about the sessions of idle_sessions.py.

1. How many records are left when each machine first adds up its own records
   for a key, with the sessions split evenly over the machines at random?
2. How much of a shelf of ten changes under a cap when counts are divided by
   sqrt(c_a c_b), against the raw counts that idle_sessions.py compares?

Counts only, nothing is timed.

  python3 combine_and_cap.py ratings.csv books.csv > combine_and_cap.txt
"""
import csv
import sys

import numpy as np
import scipy.sparse as sp

LIMIT = 200
a = np.loadtxt(sys.argv[1], delimiter=",", skiprows=1, dtype=np.int32)
user, book = a[:, 0], a[:, 1]
N = len(user)
title = {int(r["book_id"]): r["title"] for r in csv.DictReader(open(sys.argv[2], encoding="utf-8"))}
order = np.argsort(user, kind="stable")
first = np.flatnonzero(np.r_[True, ~((np.diff(user[order]) == 0) & (np.diff(order) - 1 <= LIMIT))])
size = np.diff(np.r_[first, N])
session = np.repeat(np.arange(len(first)), size)
shelf = book[order]


def matrix(rows, cols):
    return sp.csr_matrix((np.ones(len(cols), np.int32), (rows, cols)), shape=(len(first), 10001))


held = matrix(session, shelf)
held_multi = held[np.flatnonzero(size >= 2)]
print("before:", int((size.astype(np.int64) * (size - 1) // 2).sum()), "pairs,", held_multi.nnz, "rows")
rng = np.random.default_rng(0)
for machines in (10, 100, 1000):
    where = rng.permutation(held_multi.shape[0]) % machines
    pairs = rows = 0
    for m in range(machines):
        part = held_multi[np.flatnonzero(where == m)]
        both = sp.triu(part.T @ part, 1)
        pairs += both.nnz
        rows += len(np.unique(part.indices))
    print(f"added up on {machines} machines: {pairs} pairs, {rows} rows")

top = np.argsort(-np.bincount(book, minlength=10001), kind="stable")[:1000]


def shelves(h):
    together = np.asarray((h[:, top].T @ h).todense()).astype(np.int64)
    together[np.arange(1000), top] = 0
    alone = np.asarray(h.sum(0)).ravel()
    fair = together / np.sqrt(np.maximum(alone[top], 1.0)[:, None] * np.maximum(alone, 1.0)[None])
    return [np.argsort(-t, axis=1, kind="stable")[:, :10] for t in (together, fair)], together, alone


def kept(x, y):
    return np.mean([len(set(p) & set(q)) for p, q in zip(x.tolist(), y.tolist())])


full, together, alone = shelves(held)
row = top.tolist().index(13)
for name, t in zip(("as counted", "divided"), full):
    print(f"{name}:")
    for b in t[row]:
        print(f"  {title[int(b)]}: {together[row, b]} sessions with 1984, {alone[b]} in all")
for cap in (50, 20):
    for seed in (0, 1, 2):
        by = np.lexsort((np.random.default_rng(seed).random(N), session))
        use = by[(np.arange(N) - np.repeat(first, size)) < cap]
        ten, _, _ = shelves(matrix(session[use], shelf[use]))
        print(f"at most {cap} books (seed {seed}): {kept(full[0], ten[0]):.2f} of 10 unchanged as counted, {kept(full[1], ten[1]):.2f} divided")
