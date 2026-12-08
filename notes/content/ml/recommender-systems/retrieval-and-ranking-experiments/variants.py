"""IVF coarse-quantizer variants for inner-product search over ALS item vectors:
plain k-means with inner-product assignment (the baseline in run_quality.py),
spherical k-means, and Euclidean IVF after appending sqrt(M^2 - |g|^2) to every
item vector (and 0 to every query), which makes all item norms equal to M and
turns the inner-product order into the Euclidean-distance order.

Usage: python variants.py RATINGS_CSV OUT_DIR   (needs OUT_DIR/als_seed{0,1,2}.npz)
"""
import json, os, sys
import numpy as np
import faiss
import common

RATINGS, OUT = sys.argv[1], sys.argv[2]
NLIST, NPROBES, K = 100, [1, 2, 4, 8, 16, 32, 64], 100
faiss.omp_set_num_threads(2)
train, seen, heldout = common.load(RATINGS)
ev = common.eval_users(heldout, 10000, seed=1)
res = {"nlist": NLIST, "k": K, "nprobes": NPROBES, "runs": []}
for s in [0, 1, 2]:
    z = np.load(os.path.join(OUT, f"als_seed{s}.npz"))
    U, V = z["U"], z["V"]
    top = np.empty((len(ev), K), np.int64)
    for c0 in range(0, len(ev), 1000):
        uu = ev[c0:c0 + 1000]
        S = U[uu] @ V.T
        S[seen[uu].nonzero()] = -np.inf
        top[c0:c0 + 1000] = np.argsort(-S, axis=1, kind="stable")[:, :K]
    norms = np.linalg.norm(V, axis=1)
    M = norms.max()
    Vx = np.hstack([V, np.sqrt(np.maximum(M * M - norms ** 2, 0))[:, None]]).astype(np.float32)
    Ux = np.hstack([U[ev], np.zeros((len(ev), 1), np.float32)]).astype(np.float32)
    for km in [0, 1, 2]:
        for name in ["ip", "spherical", "euclid_transform"]:
            if name == "euclid_transform":
                ivf = faiss.IndexIVFFlat(faiss.IndexFlatL2(65), 65, NLIST, faiss.METRIC_L2)
                ivf.cp.seed = km
                ivf.train(Vx)
                a = ivf.quantizer.search(Vx, 1)[1][:, 0]
                C = ivf.quantizer.reconstruct_n(0, NLIST)
                # lists ranked by distance from the query to each centroid
                dq = (Ux ** 2).sum(1)[:, None] - 2 * Ux @ C.T + (C ** 2).sum(1)[None, :]
                porder = np.argsort(dq, axis=1, kind="stable")
            else:
                ivf = faiss.IndexIVFFlat(faiss.IndexFlatIP(64), 64, NLIST, faiss.METRIC_INNER_PRODUCT)
                ivf.cp.seed = km
                ivf.cp.spherical = name == "spherical"
                ivf.train(V)
                a = ivf.quantizer.search(V, 1)[1][:, 0]
                C = ivf.quantizer.reconstruct_n(0, NLIST)
                porder = np.argsort(-(U[ev] @ C.T), axis=1, kind="stable")
            prank = np.empty_like(porder)
            np.put_along_axis(prank, porder, np.arange(NLIST)[None, :].repeat(len(ev), 0), 1)
            sizes = np.bincount(a, minlength=NLIST)
            ip = np.take_along_axis(prank, a[top], 1)
            rec = {p: float((ip < p).mean()) for p in NPROBES}
            scan = {p: float(np.take_along_axis(np.broadcast_to(sizes, prank.shape), porder[:, :p], 1).sum(1).mean()) for p in NPROBES}
            res["runs"].append({"als_seed": s, "km_seed": km, "variant": name, "recall": rec, "scanned": scan,
                                "size_min": int(sizes.min()), "size_max": int(sizes.max())})
            print(s, km, name, {p: round(rec[p], 3) for p in NPROBES}, {p: round(scan[p]) for p in [8, 16]}, sizes.min(), sizes.max(), flush=True)
json.dump(res, open(os.path.join(OUT, "variants.json"), "w"), indent=1)
