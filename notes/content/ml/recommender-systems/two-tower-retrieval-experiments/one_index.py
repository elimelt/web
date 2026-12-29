"""Does one approximate index serve every b?

  python one_index.py ratings.csv models/inb256-s0.npz

An inverted file of 100 k-means lists over the 33 numbers of every book (its vector and
its centred log p). A query (user vector, b) scans the 10 lists whose centres have the
highest inner product with it. Prints the share of the exact top 50 that it finds, for
2,000 readers and three k-means seeds. Books already read are not filtered out.
"""
import sys
from pathlib import Path

import numpy as np
from sklearn.cluster import KMeans

sys.path.insert(0, str(Path(__file__).parent))
import twotower as tt
from dial import prepare


def found(U, X, lists, probe, b=None):
    Q = U if b is None else np.hstack([U, np.full((len(U), 1), b, np.float32)])
    S = Q @ X.T
    exact = np.argpartition(-S, 50, axis=1)[:, :50]
    near = np.argpartition(-(Q @ lists.cluster_centers_.T), probe, axis=1)[:, :probe]
    return np.mean([np.isin(lists.labels_[e], n).mean() for e, n in zip(exact, near)])


if __name__ == "__main__":
    d = prepare(tt.load(sys.argv[1]))
    z = np.load(sys.argv[2])
    lp = d["log_p"] - d["log_p"].mean()
    U, V = z["U"][d["users"][:2000]], z["V"]
    X = np.hstack([V, lp[:, None]])
    rows = []
    for seed in range(3):
        plain = KMeans(100, n_init=1, random_state=seed).fit(V)
        longer = KMeans(100, n_init=1, random_state=seed).fit(X)
        rows.append([found(U, V, plain, 10)] + [found(U, X, longer, 10, b) for b in (0, 0.5, 1, 1.5)])
    print("32 numbers | 33 numbers at b = 0, 0.5, 1, 1.5")
    print(np.round(rows, 3))
