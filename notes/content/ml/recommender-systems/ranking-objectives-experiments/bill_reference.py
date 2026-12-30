"""Independent values for the page's figure and listing.

Squared error and NDCG come from scikit-learn, the pairwise loss from its
binary log loss on score differences. Pushes are finite differences of the
loss; for LambdaRank the weight of a pair is found by swapping the two scores
and calling ndcg_score again, then held fixed. pushes.py must agree with them,
and so must the figure's TypeScript, which is tested on bill-reference.json.

Usage: python bill_reference.py   (numpy, scikit-learn)
"""

import json
from pathlib import Path

import numpy as np
from sklearn.metrics import log_loss, mean_squared_error, ndcg_score

from pushes import pushes

rng = np.random.default_rng(20261229)
GRADES = [3, 2, 2, 2, 1, 1, 1, 0]
EVEN = [3.25, 2.75, 2.25, 1.75, 1.25, 0.75, 0.25, -0.25]
lists = [
    (GRADES, [2.3, 2.5, 2.0, 1.8, 1.1, 0.9, 1.0, 0.2]),
    (GRADES, [4.3, 4.5, 4.0, 3.8, 3.1, 2.9, 3.0, 2.2]),
    (GRADES, EVEN),
    (GRADES, [2.75, 3.25] + EVEN[2:]),
    (GRADES, EVEN[:6] + [-0.25, 0.25]),
    (GRADES, [2.75, 3.25, 2.25, -0.25, 1.75, 1.25, 0.75, 0.25]),
]
while len(lists) < 46:
    n = int(rng.integers(2, 11))
    g = rng.integers(0, 5, n)
    if len(set(g.tolist())) > 1:
        lists.append((g.tolist(), rng.normal(1.5, 1.5, n).round(3).tolist()))


def ndcg(g, s):
    return ndcg_score([2.0 ** np.array(g) - 1], [s])


def pair_loss(g, s, weights):
    """Sum of log(1 + e^-(s_i - s_j)), each pair times its weight."""
    ij = [(i, j) for i in range(len(g)) for j in range(len(g)) if g[i] > g[j]]
    p = [1 / (1 + np.exp(s[j] - s[i])) for i, j in ij]
    return log_loss([1] * len(p), p, labels=[0, 1], normalize=False,
                    sample_weight=[weights[k] for k in ij])


def slope(f, s, h=1e-5):
    out = []
    for k in range(len(s)):
        up, down = np.array(s, float), np.array(s, float)
        up[k] += h
        down[k] -= h
        out.append((f(up) - f(down)) / (2 * h))
    return np.array(out)


cases, worst = [], 0.0
for g, s in lists:
    ij = [(i, j) for i in range(len(g)) for j in range(len(g)) if g[i] > g[j]]
    one = dict.fromkeys(ij, 1.0)
    swapped = {}
    for i, j in ij:
        t = list(s)
        t[i], t[j] = t[j], t[i]
        swapped[i, j] = abs(ndcg(g, t) - ndcg(g, s))
    ranknet = -slope(lambda x: pair_loss(g, x, one), s)
    lambdarank = -slope(lambda x: pair_loss(g, x, swapped), s)
    worst = max(worst, np.abs(pushes(s, g, False) - ranknet).max(),
                np.abs(pushes(s, g, True) - lambdarank).max())
    cases.append({
        "grades": g, "scores": s,
        "squared": float(mean_squared_error(g, s) * len(g)),
        "pairs": float(pair_loss(g, s, one)),
        "ndcg": float(1 - ndcg(g, s)),
        "push_squared": [2.0 * (a - b) for a, b in zip(g, s)],
        "push_pairs": ranknet.round(8).tolist(),
        "push_ndcg": lambdarank.round(8).tolist(),
    })
assert worst < 1e-6, worst
Path(__file__).with_name("bill-reference.json").write_text(json.dumps(cases))
print(f"{len(cases)} lists; pushes.py differs from finite differences by at most {worst:.1e}")

# Equal scores still get places, so a model that starts from zero can learn.
start = pushes([0.0] * 8, GRADES, True)
assert start[0] > 0 > start[7], start
print("LambdaRank's pushes on eight equal scores:", np.round(start, 3))

# The opening example: one click and two passes, summed cross-entropy.
for s in ([0.5, 0.6, 0.05], [0.6, 0.55, 0.55]):
    print(s, round(log_loss([1, 0, 0], s, normalize=False), 3))

# One list, two conventions, and a list with nothing relevant in it.
g, s = lists[3]
print("gain 2^g - 1:", round(ndcg(g, s), 3), " gain g:", round(ndcg_score([g], [s]), 3))
print("no relevant document, scikit-learn:", ndcg_score([[0, 0, 0]], [[3, 2, 1]]))
