"""Per-request latency of exact and IVF retrieval (faiss, one thread) and of
EASE scoring for k candidates versus the whole catalog (numpy, one thread).

Usage: OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 python bench.py RATINGS_CSV OUT_DIR
Needs OUT_DIR/als_seed0.npz and OUT_DIR/ease_B.npy from run_quality.py.
"""
import json, os, sys, time
import numpy as np
import faiss
import common

RATINGS, OUT = sys.argv[1], sys.argv[2]
faiss.omp_set_num_threads(1)
REPS, NQ, K = 7, 1000, 200
train, seen, heldout = common.load(RATINGS)
ev = common.eval_users(heldout, 10000, seed=1)[:NQ]
z = np.load(os.path.join(OUT, "als_seed0.npz"))
U, V = z["U"], z["V"]
Q = np.ascontiguousarray(U[ev])
B = np.load(os.path.join(OUT, "ease_B.npy"))
hist = [train[u].indices for u in ev]


def per_query(fn):
    """median, min, max over REPS of mean microseconds per query"""
    ts = []
    for _ in range(REPS):
        t = time.perf_counter()
        for j in range(NQ):
            fn(j)
        ts.append((time.perf_counter() - t) / NQ * 1e6)
    return {"median_us": float(np.median(ts)), "min_us": float(min(ts)), "max_us": float(max(ts))}


res = {"nq": NQ, "reps": REPS, "k": K, "faiss": faiss.__version__, "numpy": np.__version__}
flat = faiss.IndexFlatIP(64); flat.add(V)
res["flat"] = per_query(lambda j: flat.search(Q[j:j + 1], K))
res["numpy_full_scan"] = per_query(lambda j: np.argpartition(-(V @ Q[j]), K)[:K])
ivf = faiss.IndexIVFFlat(faiss.IndexFlatIP(64), 64, 100, faiss.METRIC_INNER_PRODUCT)
ivf.cp.seed = 0
ivf.train(V); ivf.add(V)
res["ivf"] = {}
for p in [1, 4, 16, 100]:
    ivf.nprobe = p
    res["ivf"][p] = per_query(lambda j: ivf.search(Q[j:j + 1], K))
_, cand = flat.search(Q, K)
res["ease_candidates"] = per_query(lambda j: B[np.ix_(hist[j], cand[j])].sum(0))
res["ease_full"] = per_query(lambda j: B[hist[j]].sum(0))
res["mean_history"] = float(np.mean([len(h) for h in hist]))
json.dump(res, open(os.path.join(OUT, "bench.json"), "w"), indent=1)
print(json.dumps(res, indent=1))
