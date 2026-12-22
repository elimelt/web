"""Fixture for test/calibration-bend.test.mjs. From the recorded histograms
(figure-hist.json, fold-split seed 0) it expands every bin into per-impression
rows, applies a map given by its log-odds control points, and computes NE and
the calibration ratio as common.py in the experiments directory does, AUC from
average ranks (Mann-Whitney), and the isotonic fit as the slopes of the
greatest convex minorant of the cumulative click counts. sklearn is not
installed here; IsotonicRegression computes the same fit.

  python3 test/calibration-bend.gen.py > test/calibration-bend.fixture.json
"""
import json, os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
HIST = os.path.join(HERE, "../../../../content/ml/recommender-systems/predicting-clicks-on-ads-at-facebook-experiments/results/figure-hist.json")
XS = np.array([-7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3], float)

def apply(ys, z):
    j = np.clip(np.searchsorted(XS, z, side="left") - 1, 0, len(XS) - 2)
    t = (z - XS[j]) / (XS[j + 1] - XS[j])
    return 1 / (1 + np.exp(-(ys[j] + t * (ys[j + 1] - ys[j]))))

def avg_ranks(s):
    order = np.argsort(s, kind="mergesort")
    ranks = np.empty(len(s))
    sorted_s = s[order]
    i = 0
    while i < len(s):
        j = i
        while j + 1 < len(s) and sorted_s[j + 1] == sorted_s[i]:
            j += 1
        ranks[order[i:j + 1]] = (i + j) / 2 + 1
        i = j + 1
    return ranks

def metrics(y, q):
    p = np.clip(q, 1e-12, 1 - 1e-12)
    h = -np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))
    b = y.mean()
    ne = h / -(b * np.log(b) + (1 - b) * np.log(1 - b))
    r = avg_ranks(q)
    P, N = y.sum(), len(y) - y.sum()
    auc = (r[y == 1].sum() - P * (P + 1) / 2) / (P * N)
    return {"ne": float(ne), "cal": float(q.mean() / b), "auc": float(auc)}

def gcm_isotonic(n, k):
    # cumulative-sum diagram (W, S); isotonic values are the left slopes of its greatest convex minorant
    W = np.concatenate([[0], np.cumsum(n)]).astype(float)
    S = np.concatenate([[0], np.cumsum(k)]).astype(float)
    hull = [0]
    for i in range(1, len(W)):
        while len(hull) >= 2:
            a, b = hull[-2], hull[-1]
            if (S[b] - S[a]) * (W[i] - W[a]) >= (S[i] - S[a]) * (W[b] - W[a]):
                hull.pop()
            else:
                break
        hull.append(i)
    out = np.empty(len(n))
    for a, b in zip(hull, hull[1:]):
        out[a:b] = (S[b] - S[a]) / (W[b] - W[a])
    return out

def main():
    with open(HIST) as fh:
        d = json.load(fh)
    rng = np.random.default_rng(14)
    cases = []
    for h in d["hist"]:
        if h["seed"] != 0:
            continue
        n = np.array(h["n"]); k = np.array(h["k"])
        keep = n > 0
        z = (h["lo"] + np.arange(len(n)) + 0.5) * d["bin"]
        z, n, k = z[keep], n[keep], k[keep]
        rows_z = np.repeat(z, n)
        y = np.concatenate([np.r_[np.ones(kk), np.zeros(nn - kk)] for nn, kk in zip(n, k)])
        maps = [XS.copy(), XS + np.log(h["w"])]
        maps.append(np.sort(XS + rng.normal(0, 0.8, len(XS))))
        maps.append(XS + rng.normal(0, 1.5, len(XS)))
        for ys in maps:
            cases.append({"w": h["w"], "ys": ys.tolist(), **metrics(y, apply(ys, rows_z))})
        iso = gcm_isotonic(n, k)
        cases.append({"w": h["w"], "iso": iso.tolist(), **metrics(y, np.repeat(iso, n))})
    print(json.dumps({"generator": "test/calibration-bend.gen.py", "cases": cases}))

main()
