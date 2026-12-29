"""Sessions of goodbooks-10k cut where a person falls silent, and what counting
pairs of books in them costs.

ratings.csv is sorted by time (its README) but holds no times, so silence is
measured in ratings by other people. A session ends when more than 200 of those
come before the same person's next rating. 200 is where gaps are rarest on a
doubling scale (gaps.json); a limit from 100 to 1,000 gives nearly the same.
make_sessions.py uses the older rule, a limit of 0.

  python3 idle_sessions.py ratings.csv > idle_sessions.txt

Also writes gaps.json (how gaps are spread, and the totals at each limit) and
sessions_400.json (400 sessions spread evenly over the file).
"""
import json
import sys
from pathlib import Path

import numpy as np
import scipy.sparse as sp

LIMIT = 200
HERE = Path(__file__).parent
a = np.loadtxt(sys.argv[1], delimiter=",", skiprows=1, dtype=np.int32)
user, book = a[:, 0], a[:, 1]
N = len(user)
order = np.argsort(user, kind="stable")  # each person's ratings side by side, in time order
same = np.diff(user[order]) == 0
gap = np.diff(order) - 1  # ratings by others in between, where `same`
shelf = book[order]


def pairs(n):
    return n * (n - 1) // 2


def starts(limit):
    return np.flatnonzero(np.r_[True, ~(same & (gap <= limit))])


def sizes(first):
    return np.diff(np.r_[first, N]).astype(np.int64)


def report(limit):
    size = sizes(starts(limit))
    size = size[size >= 2]
    return {"limit": limit, "sessions": len(size), "pairs": int(pairs(size).sum()), "rows": int(size.sum()),
            "long": int((size > 20).sum()), "longPairs": int(pairs(size[size > 20]).sum())}


# Gaps and totals. Edges double and pass through 200; -1 stands for "never cut".
edges = [0, 1, 3, 6, 12, 25] + [50 * 2**k for k in range(18)]
gaps = gap[same]
bins = [int(((gaps > lo) & (gaps <= hi)).sum()) for lo, hi in zip([-1] + edges, edges)]
assert sum(bins) == len(gaps)
cuts = [report(e) for e in edges]
(HERE / "gaps.json").write_text(json.dumps({"edges": edges, "bins": bins, "cuts": cuts}, separators=(",", ":")) + "\n")
print("two ratings in a row by one person:", bins[0], "of", len(gaps), "steps")
for limit in (0, 100, LIMIT, 1000, N):
    r = report(limit)
    print(f"limit {limit}: {r['sessions']} sessions of 2 or more, {r['pairs']} pair records, {r['rows']} row records, "
          f"over 20 books: {r['long'] / r['sessions']:.1%} of sessions, {r['longPairs'] / r['pairs']:.1%} of pair records")

first = starts(LIMIT)
size = sizes(first)
multi = np.flatnonzero(size >= 2)
print("median books:", int(np.median(size[multi])), " largest:", size.max())

# 400 sessions spread evenly over the file, by the row they start in.
multi = multi[np.argsort(order[first[multi]])]
sample = multi[(np.arange(400) + 0.5).astype(int) * (len(multi) // 400) + len(multi) // 800]
rows = [shelf[first[s]:first[s] + size[s]].tolist() for s in sample]
(HERE / "sessions_400.json").write_text(json.dumps({"rule": __doc__.split("\n\n")[1], "sessions": [" ".join(map(str, r)) for r in rows]}, separators=(",", ":")) + "\n")

for row in (448563, 524675, 903716, 1640791):
    s = np.searchsorted(first, np.flatnonzero(order == row - 2)[0], "right") - 1
    print("the session starting in row", row, "holds books", shelf[first[s]:first[s] + size[s]].tolist())

# Companions of the 1,000 most-rated books.
ratings = np.bincount(book, minlength=10001)
top = np.argsort(-ratings, kind="stable")[:1000]


def counts(limit, cap=None, seed=0):
    first = starts(limit)
    session = np.repeat(np.arange(len(first)), sizes(first))
    books = shelf
    if cap:  # keep `cap` random books of each session
        by = np.lexsort((np.random.default_rng(seed).random(N), session))
        rank = np.arange(N) - np.repeat(first, sizes(first))
        session, books = session[by[rank < cap]], shelf[by[rank < cap]]
    held = sp.csr_matrix((np.ones(len(books), np.int32), (session, books)), shape=(len(first), 10001))
    together = np.asarray((held[:, top].T @ held).todense())
    together[np.arange(1000), top] = 0
    return together, np.asarray(held.sum(0)).ravel(), int(pairs(np.bincount(session).astype(np.int64)).sum())


def ten(score):
    return np.argsort(-score, axis=1, kind="stable")[:, :10]


def kept(x, y):
    return np.mean([len(set(p) & set(q)) for p, q in zip(x.tolist(), y.tolist())])


together, alone, total = counts(LIMIT)
full = ten(together)
i, j = np.unravel_index(together.argmax(), together.shape)
row = top.tolist().index(13)
print("1984 with Animal Farm (books 13, 14):", together[row, 14], " most frequent pair: books", top[i], j, together[i, j])
for limit in (0, 100, 1000, N):
    print(f"limit {limit}: {kept(full, ten(counts(limit)[0])):.2f} of the 10 companions as at {LIMIT}")
for cap in (100, 50, 20, 10):
    for seed in (0, 1, 2):
        t, _, sent = counts(LIMIT, cap, seed)
        print(f"at most {cap} random books per session (seed {seed}): {sent} records, {1 - sent / total:.1%} fewer, {kept(full, ten(t)):.2f} of the 10 companions unchanged")

# The same counts, divided by the root of the product of the two books' own counts.
fair = together / np.sqrt(alone[top][:, None] * np.maximum(alone, 1.0)[None])
for name, t in (("as counted", full), ("divided", ten(fair))):
    print(f"{name}: the 50 most-rated books take {np.isin(t, top[:50]).mean():.1%} of the places; 1984 is shown with",
          [(int(b), int(together[row, b]), int(alone[b]), round(float(fair[row, b]), 3)) for b in t[row]])
print("sessions with 1984:", alone[13])
