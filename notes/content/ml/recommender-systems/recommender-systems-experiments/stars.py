"""First measure: how far off are predicted stars?  python3 stars.py ratings.csv

One rating in ten is held back at random. Writes results/stars.json.
"""
import json, sys
import numpy as np, torch
from scipy.stats import rankdata
from common import *

torch.set_num_threads(2)
u, i, r = load(sys.argv[1])
k, lam, power = best_star_setting()
n = np.bincount(i, minlength=NI)
out = dict(setting=[k, lam, power], ratings=len(r), readers=NU, books=NI, filled=len(r) / NU / NI, mean=float(r.mean()),
           stars=(np.bincount(r)[1:] / len(r)).round(4).tolist(), per_reader_median=float(np.median(np.bincount(u))),
           top100=float(np.sort(n)[::-1][:100].sum() / len(r)))

te = np.random.default_rng(0).random(len(r)) < .1    # the validation tenth goes back into training
U, I, Rr, Ut, It, Rt = u[~te], i[~te], r[~te], u[te], i[te], r[te]
mean = lambda at, m: (np.bincount(at, Rr - Rr.mean(), m) / (np.bincount(at, minlength=m) + 5)) + Rr.mean()


def told_apart(score):
    """Of one reader's held-back books, how often does a liked one (4-5) score above one with 1-3?"""
    o = np.argsort(Ut, kind="stable")
    cut = np.flatnonzero(np.diff(Ut[o])) + 1
    a = []
    for q in np.split(o, cut):
        good = Rt[q] >= 4
        g, b = good.sum(), (~good).sum()
        if g and b:
            a.append((rankdata(score[q])[good].sum() - g * (g + 1) / 2) / (g * b))
    return float(np.mean(a)), len(a)


p0 = {"one number": np.full(len(Rt), Rr.mean()), "book's average": mean(I, NI)[It], "reader's average": mean(U, NU)[Ut]}
m0 = star_model(U, I, Rr, 0, 0, 0, 5, 0)
p0["both averages"] = predict(m0, Ut, It)
out["rmse"] = {a: rmse(p, Rt) for a, p in p0.items()}
out["told_apart"] = {a: told_apart(p) for a, p in p0.items() if a in ("book's average", "both averages")}
out["rmse_factors"], out["told_apart_factors"], out["spread"] = [], [], []
for seed in range(3):
    m = star_model(U, I, Rr, k, lam, power, 10, seed)
    p = predict(m, Ut, It)
    own = p - (m[0] + m[1][Ut] + m[2][It]).numpy()
    out["rmse_factors"].append(rmse(p, Rt)); out["told_apart_factors"].append(told_apart(p)[0])
    out["spread"].append([float((p - own).std()), float(own.std())])
    print(out["rmse_factors"][-1], out["told_apart_factors"][-1], out["spread"][-1], flush=True)

X = csr(U, I, np.ones(len(U)))
B = torch.from_numpy(ease(X, 100))
s = np.zeros(len(Rt), np.float32)
o = np.argsort(Ut, kind="stable")
for c in range(0, NU, 4000):
    S = np.asarray(X[c:c + 4000] @ B.numpy())
    q = o[np.searchsorted(Ut[o], c):np.searchsorted(Ut[o], c + 4000)]
    s[q] = S[Ut[q] - c, It[q]]
out["told_apart"]["item weights"] = told_apart(s)
out["told_apart"]["bestsellers"] = told_apart(np.bincount(I, minlength=NI)[It].astype(float))
json.dump(out, open("results/stars.json", "w"), indent=1); print(json.dumps(out, indent=1))
