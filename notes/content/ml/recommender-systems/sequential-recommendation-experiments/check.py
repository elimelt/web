"""The printed functions against the sparse ones the measurements use.

    python3 check.py          on 4,000 readers and the 2,000 most rated books
"""
import numpy as np

from data import Data, votes
from recency import alike, nearest, score

d = Data()
likes = d.likes[:4000, :2000].tocsr()
rng = np.random.default_rng(0)
for trust in (np.ones(4000), 1 / np.maximum(np.asarray(likes.sum(1)).ravel(), 1)):
    dense = nearest(alike(likes, trust))
    fast = votes(likes, trust).toarray()
    assert np.allclose(dense, fast, atol=1e-6)
    h = rng.permutation(2000)[:30]
    for half in (np.inf, 1, 5):
        slow = sum(0.5 ** ((29 - n) / half) * dense[b] for n, b in enumerate(h))
        assert np.allclose(score(h, dense, half), slow)
print("ok")
