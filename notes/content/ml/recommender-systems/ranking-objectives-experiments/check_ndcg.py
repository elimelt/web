"""Per-query check of ltr_bench.ndcg_at against sklearn.metrics.ndcg_score.

Random untied scores on every query with IDCG > 0 and at least two documents;
prints the largest absolute difference at k = 1, 5, 10 and the full list.
The split means in results.json differ from the sklearn column by up to a few
thousandths only because that column skips the one single-document query and,
for tree models, sklearn averages over tied scores while ndcg_at breaks ties
by document order.

Usage: python check_ndcg.py --cache DIR
"""

import argparse

import numpy as np
from sklearn.metrics import ndcg_score

import ltr_bench as L

ap = argparse.ArgumentParser()
ap.add_argument("--cache", required=True)
X, y, queries = L.load(ap.parse_args().cache)
rng = np.random.default_rng(0)
worst = {}
n = 0
for _ in range(20):
    for q in queries:
        if y[q].max() == 0 or len(q) < 2:
            continue
        s = rng.random(len(q))
        n += 1
        for k in (1, 5, 10, None):
            ref = ndcg_score([L.gains(y[q].astype(float))], [s], k=k)
            worst[k] = max(worst.get(k, 0.0), abs(L.ndcg_at(y[q], s, k) - ref))
print(f"{n} query evaluations; max |ndcg_at - sklearn|:", {str(k): v for k, v in worst.items()})
