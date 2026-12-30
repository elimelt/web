"""What an inverted file loses, by place in the exact result, and why the loss
in hits is smaller than the loss in recall. NumPy only (ivf.py); the recorded
faiss runs in results/quality.json are the reference.

Usage: python index_losses.py RATINGS_CSV WORK_DIR RESULTS_DIR
Needs WORK_DIR/als{0,1,2}.npz from pipeline.py.
"""
import json, os, sys
import numpy as np
import common, ivf

RATINGS, WORK, OUT = sys.argv[1:4]
train, seen, held = common.load(RATINGS)
ev = common.eval_users(held, 10000, seed=1)
P, K = [1, 2, 4, 8, 16, 32, 64], 100
runs = []
for s in range(3):
    z = np.load(os.path.join(WORK, f"als{s}.npz")); U, V = z["U"], z["V"]
    for km in range(3):
        C, lists = ivf.build(V, 100, seed=km)
        home = np.empty(len(V), int)
        for l, x in enumerate(lists): home[x] = l
        pr = np.argsort(np.argsort(-(U[ev] @ C.T), axis=1, kind="stable"), axis=1)
        rec = {p: np.zeros(K) for p in P}; n = {p: np.zeros(3) for p in P}; hist = np.zeros(K)
        for c in range(0, len(ev), 500):
            x = ev[c:c + 500]; r = np.arange(len(x))
            S = U[x] @ V.T; S[seen[x].nonzero()] = -np.inf
            t = np.argpartition(-S, K, axis=1)[:, :K]
            t = np.take_along_axis(t, np.argsort(-np.take_along_axis(S, t, 1), 1), 1)
            h = held[x]; above = S > S[r, h][:, None]; er = above.sum(1)
            np.add.at(hist, er[er < K], 1)
            q = pr[c:c + 500]; ql = q[:, home]
            for p in P:
                rec[p] += (np.take_along_axis(ql, t, 1) < p).sum(0)
                opened = ql[r, h] < p
                ir = (above & (ql < p)).sum(1)
                n[p] += [(er < K).sum(), ((er < K) & opened).sum(), (opened & (ir < K)).sum()]
        N = len(ev)
        runs.append({"als_seed": s, "km_seed": km, "exact_place_of_hits": (hist / N).tolist(),
                     "by_place": {p: (rec[p] / N).tolist() for p in P},
                     "exact_hits": n[1][0] / N,
                     "kept": {p: n[p][1] / N for p in P}, "with_promoted": {p: n[p][2] / N for p in P}})
        b = runs[-1]
        print(s, km, "recall", {p: round(float(np.mean(b["by_place"][p])), 3) for p in P}, "exact", b["exact_hits"],
              "kept8", b["kept"][8], "with promoted8", b["with_promoted"][8], flush=True)
json.dump(runs, open(os.path.join(OUT, "index_losses.json"), "w"))
m = lambda f: np.mean([f(r) for r in runs], axis=0)
bp = m(lambda r: r["by_place"][8])
print("recall by place at 8 lists:", [round(float(bp[i:i + 10].mean()), 3) for i in range(0, 100, 10)], bp[0])
hp = m(lambda r: r["exact_place_of_hits"]); print("hits by place decile", [round(float(hp[i:i + 10].sum()), 4) for i in range(0, 100, 10)])
print("exact", m(lambda r: r["exact_hits"]), "kept", m(lambda r: r["kept"][8]), "with promoted", m(lambda r: r["with_promoted"][8]))
