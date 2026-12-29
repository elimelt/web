"""Hide one book from the middle of a reader's list and guess it, with and without the books that came after.

goodbooks-10k at commit 6dd165b (https://github.com/zygmuntz/goodbooks-10k), ratings of 4 and 5 stars. The file keeps
each reader's ratings in the order they were given. Book similarities are cosines learned from readers who are never
tested. The same table scores both conditions: ten books before the hidden one, or five before and five after.

Usage: python peek.py <folder with ratings.csv and books.csv> [file for examples]   (about 3 minutes, 2 GB)
"""
import json
import re
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import scipy.sparse as sp

ROOT = Path(sys.argv[1])
READERS, DRAWS, CONTEXT = 10_000, 5, 10

ratings = pd.read_csv(ROOT / "ratings.csv", dtype=np.int32)
liked = ratings[ratings.rating >= 4].sort_values("user_id", kind="stable")
users, books = liked.user_id.to_numpy() - 1, liked.book_id.to_numpy() - 1
n_users, n_books = users.max() + 1, ratings.book_id.max()
start = np.searchsorted(users, np.arange(n_users))
end = np.searchsorted(users, np.arange(n_users), side="right")
long_enough = np.nonzero(end - start >= 2 * CONTEXT + 2)[0]

info = pd.read_csv(ROOT / "books.csv").sort_values("book_id")
# "J.K. Rowling, Mary GrandPré" -> "jkrowling": first author, letters only
author = info.authors.map(lambda a: re.sub(r"[^a-z]", "", a.split(",")[0].lower())).to_numpy()


title = info.title.to_numpy()


def similarities(test_users):
    keep = ~np.isin(users, test_users)
    X = sp.csr_matrix((np.ones(keep.sum(), np.float32), (users[keep], books[keep])), shape=(n_users, n_books))
    C = (X.T @ X).toarray().astype(np.float32)
    d = 1 / np.sqrt(np.maximum(np.diag(C), 1))
    C *= d[:, None]
    C *= d[None]
    np.fill_diagonal(C, 0)
    for row in C:  # each book speaks for its 100 nearest only
        row[row < np.partition(row, -100)[-100]] = 0
    return C


def rank(K, context, hidden):
    s = K[context].sum(0)
    s[context] = -np.inf
    return int((s > s[hidden]).sum()) + 1, s


results, examples = [], []
for draw in range(DRAWS):
    rng = np.random.default_rng(draw)
    test = np.sort(rng.choice(long_enough, READERS, replace=False))
    K = similarities(test)
    hits = {"before": [], "both": []}
    same = []
    for x in test:
        seq = books[start[x]:end[x]]
        p = int(rng.integers(CONTEXT, len(seq) - CONTEXT))
        half = CONTEXT // 2
        before, both = seq[p - CONTEXT:p], np.r_[seq[p - half:p], seq[p + 1:p + 1 + half]]
        r1, _ = rank(K, before, seq[p])
        r2, _ = rank(K, both, seq[p])
        hits["before"].append(r1)
        hits["both"].append(r2)
        same.append(bool((author[seq[p + 1:p + 1 + half]] == author[seq[p]]).any()))
        if draw == 0 and r1 > 50 and r2 == 1:
            examples.append(dict(user=int(x) + 1, rank_before=r1, rank_both=r2,
                                 before=[title[b] for b in seq[p - half:p]], hidden=title[seq[p]],
                                 after=[title[b] for b in seq[p + 1:p + 1 + half]]))
    b, a, same = np.array(hits["before"]) <= 10, np.array(hits["both"]) <= 10, np.array(same)
    results.append(dict(draw=draw, before=b.mean(), both=a.mean(), same_author_after=same.mean(),
                        before_if_same=b[same].mean(), both_if_same=a[same].mean(),
                        before_if_not=b[~same].mean(), both_if_not=a[~same].mean()))
    print({k: round(float(v), 4) for k, v in results[-1].items()}, flush=True)

table = pd.DataFrame(results).drop(columns="draw")
summary = {c: [round(table[c].mean(), 4), round(table[c].min(), 4), round(table[c].max(), 4)] for c in table}
out = Path(__file__).with_name("peek-results.json")
out.write_text(json.dumps({"readers_per_draw": READERS, "draws": DRAWS, "mean_min_max": summary}, indent=1) + "\n")
print(summary)
if len(sys.argv) > 2:  # readers for whom the other side gives the book away; the note shows one of them
    Path(sys.argv[2]).write_text(json.dumps(examples, indent=1, ensure_ascii=False))
