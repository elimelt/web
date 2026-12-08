"""Independent reference values for the RankingLambdas figure's tests.

Metrics come from scikit-learn (dcg_score, ndcg_score) applied to gains
2^grade - 1; |delta NDCG| for a pair is computed by swapping the two
documents' scores and calling ndcg_score again, never from the closed form
the figure uses. Writes figure-reference.json.

Usage: python figure_reference.py   (numpy, scikit-learn)
"""

import json
import math
import os

import numpy as np
from sklearn.metrics import dcg_score, ndcg_score

REL_MIN = 2
rng = np.random.default_rng(20261208)
cases = []
fixed = ["DFAGBHEC", "ABCDEFGH", "BCDEFGHA", "HGFEDCBA"]
grade_of = dict(zip("ABCDEFGH", [3, 2, 2, 1, 1, 0, 0, 0]))
lists = [[grade_of[c] for c in order] for order in fixed]
for _ in range(40):
    n = int(rng.integers(2, 11))
    lists.append([int(g) for g in rng.integers(0, 5, n)])

for grades in lists:
    n = len(grades)
    g = np.array([2.0 ** x - 1 for x in grades])
    scores = np.array([float(n - r) for r in range(1, n + 1)])  # rank order, spacing 1
    case = {"grades": grades, "metrics": {}, "ranknet": [0.0] * n, "lambdarank": [0.0] * n}
    for k in range(1, n + 1):
        rec = {"dcg": float(dcg_score([g], [scores], k=k))}
        rec["ndcg"] = float(ndcg_score([g], [scores], k=k)) if g.max() > 0 else None
        top = grades[:k]
        rec["precision"] = sum(x >= REL_MIN for x in top) / k
        first = next((i for i, x in enumerate(grades) if x >= REL_MIN), None)
        rec["rr"] = 0.0 if first is None else 1.0 / (first + 1)
        case["metrics"][str(k)] = rec
    # pair accuracy by brute force over all ordered pairs
    right = sum(1 for a in range(n) for b in range(n) if a < b and grades[a] > grades[b])
    total = sum(1 for a in range(n) for b in range(n) if a < b and grades[a] != grades[b])
    case["pair_accuracy"] = right / total if total else None
    base = ndcg_score([g], [scores]) if g.max() > 0 else 0.0
    for a in range(n):
        for b in range(n):
            if grades[a] <= grades[b]:
                continue
            swapped = scores.copy()
            swapped[a], swapped[b] = scores[b], scores[a]
            d = abs(ndcg_score([g], [swapped]) - base) if g.max() > 0 else 0.0
            w = 1.0 / (1.0 + math.exp(scores[a] - scores[b]))
            case["ranknet"][a] += w
            case["ranknet"][b] -= w
            case["lambdarank"][a] += w * d
            case["lambdarank"][b] -= w * d
    cases.append(case)

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "figure-reference.json")
with open(out, "w") as f:
    json.dump(cases, f, separators=(",", ":"))
print(len(cases), "cases ->", out)
