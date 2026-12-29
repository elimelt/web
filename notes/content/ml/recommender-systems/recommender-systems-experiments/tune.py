"""Choose settings on ratings that the final test never sees.  python3 tune.py ratings.csv stars|cells"""
import json, sys, time
import numpy as np, torch
from common import *

torch.set_num_threads(2)
u, i, r = load(sys.argv[1])
rows = np.arange(len(r))
last = last_liked(u, r, rows)
rest = np.setdiff1d(rows, last[last >= 0])          # the test book is out of all of this
last2 = last_liked(u, r, rest)                       # the liked book before it: validation
rest2 = np.setdiff1d(rest, last2[last2 >= 0])
target = np.where(last2 >= 0, i[last2], -1)
users = np.sort(np.random.default_rng(7).choice(np.nonzero(last2 >= 0)[0], 10000, replace=False))
seen = csr(u[rest2], i[rest2], np.ones(len(rest2)))
hit = lambda s: float((places(s, users, seen, target) < 10).mean())
out = open(f"results/tune-{sys.argv[2]}.jsonl", "a")
def log(**k):
    print(k, flush=True); out.write(json.dumps(k) + "\n"); out.flush()

if sys.argv[2] == "stars":
    part = np.random.default_rng(0).random(len(r))   # < .1 test, < .2 validation
    tr, va = part >= .2, (part >= .1) & (part < .2)
    grid = [tuple(map(float, a.split(","))) for a in sys.argv[3:]]
    for k, lam, power in grid:
        best = []
        def watch(t, m):
            best.append(rmse(predict(m, u[va], i[va]), r[va]))
        star_model(u[tr], i[tr], r[tr], int(k), lam, power, 8 if k else 3, 0, watch)
        log(k=int(k), lam=lam, power=power, rmse=[round(b, 4) for b in best])
else:
    X = seen                                         # 1 if rated at all, stars thrown away
    if "item" in sys.argv:
        for lam in (100, 200, 400, 800):
            B = ease(X, lam); log(model="ease", lam=lam, hit=hit(lambda q: X[q] @ B))
        for n in (20, 50, 100, 200):
            K = cosine(X, n); log(model="cosine", keep=n, hit=hit(lambda q: X[q] @ K))
    for a in sys.argv[4:]:
        k, reg, alpha = map(float, a.split(","))
        U, V = ials(X, int(k), reg, alpha, 15, 0)
        log(model="ials", k=int(k), reg=reg, alpha=alpha, hit=hit(lambda q: U[q] @ V.T))
