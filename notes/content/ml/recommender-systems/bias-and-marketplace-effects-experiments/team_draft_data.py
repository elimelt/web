"""Ranked lists for the TeamDraft figure: popularity and item-kNN top-10 lists
for goodbooks-10k users, and each user's held-out positives.

Data: goodbooks-10k ratings.csv and books.csv (github.com/zygmuntz/goodbooks-10k,
commit 6dd165b), the dataset the retrieval notes use. The file is in time order
(dataset README). Ratings >= 4 are positives. For each user with at least 40
positives, the last 10 positives in file order are held out; everything else is
training data.

  popularity  items ranked by their number of training positives
  item-kNN    score(j) = sum over the user's training positives i of
              cos(i, j), cosine between item columns of the binary
              training-positive matrix

Both rankers leave out every book the user rated in training. Users are drawn
at random (seeded) and kept when the two top-10 lists share between one and
four books and at least one held-out positive appears in either list, so the
figure shows shared books and has clicks to replay.

  python team_draft_data.py ratings.csv books.csv team-draft.json
"""
import csv
import json
import sys

import numpy as np
import scipy.sparse as sp

SEED = 20261222
HOLD = 10
MIN_POS = 40
K = 10
N_USERS = 8


def main(ratings_csv, books_csv, out):
    a = np.loadtxt(ratings_csv, delimiter=",", skiprows=1, dtype=np.int32)
    u, i, r = a[:, 0] - 1, a[:, 1] - 1, a[:, 2]
    n_users, n_items = int(u.max()) + 1, int(i.max()) + 1
    pos_rows = np.nonzero(r >= 4)[0]
    by_user = {}
    for row in pos_rows:
        by_user.setdefault(int(u[row]), []).append(int(row))
    held_rows = set()
    held = {}
    for user, rows in by_user.items():
        if len(rows) >= MIN_POS:
            tail = rows[-HOLD:]
            held_rows.update(tail)
            held[user] = [int(i[x]) for x in tail]
    keep = np.ones(len(u), bool)
    keep[list(held_rows)] = False
    tp = keep & (r >= 4)
    X = sp.csr_matrix((np.ones(tp.sum(), np.float32), (u[tp], i[tp])), shape=(n_users, n_items))
    seen = sp.csr_matrix((np.ones(keep.sum(), np.float32), (u[keep], i[keep])), shape=(n_users, n_items))
    Xc = X.tocsc()
    norms = np.sqrt(np.asarray(X.multiply(X).sum(0)).ravel())
    norms[norms == 0] = 1
    pop_count = np.asarray(X.sum(0)).ravel()

    def mask(user, scores):
        s = scores.astype(np.float64).copy()
        s[seen[user].indices] = -np.inf
        return s

    def top(scores):
        return [int(j) for j in np.argsort(-scores, kind="stable")[:K]]

    def knn_scores(user):
        P = X[user].indices
        C = (Xc.T @ Xc[:, P]).toarray()  # items x |P| co-occurrence counts
        S = C / norms[:, None] / norms[None, P]
        return S.sum(1)

    rng = np.random.default_rng(SEED)
    cands = sorted(held)
    rng.shuffle(cands)
    users = []
    for user in cands:
        pop = top(mask(user, pop_count))
        knn = top(mask(user, knn_scores(user)))
        shared = len(set(pop) & set(knn))
        hits = [j for j in held[user] if j in set(pop) | set(knn)]
        if 1 <= shared <= 4 and hits:
            hist = [int(i[x]) for x in by_user[user] if keep[x]][-3:]
            users.append({"user": user + 1, "pop": pop, "knn": knn, "held": held[user], "history": hist})
        if len(users) == N_USERS:
            break

    titles = {}
    with open(books_csv, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            titles[int(row["book_id"]) - 1] = row["title"]
    used = sorted({j for x in users for j in x["pop"] + x["knn"] + x["held"] + x["history"]})
    data = {
        "source": "goodbooks-10k (commit 6dd165b), ratings >= 4, last 10 positives per user held out",
        "k": K,
        "users": users,
        "titles": {str(j): titles[j] for j in used},
    }
    json.dump(data, open(out, "w"), indent=None, separators=(",", ":"), ensure_ascii=False)
    for x in users:
        print(x["user"], "shared", len(set(x["pop"]) & set(x["knn"])),
              "held in pop", len(set(x["held"]) & set(x["pop"])), "in knn", len(set(x["held"]) & set(x["knn"])))


if __name__ == "__main__":
    main(*sys.argv[1:4])
