"""Retrieval quality of exact and IVF search over ALS item vectors, and of an
ALS -> EASE two-stage pipeline, on goodbooks-10k.

Usage: python run_quality.py RATINGS_CSV OUT_DIR
Writes OUT_DIR/quality.json and OUT_DIR/als_seed{s}.npz, OUT_DIR/ease_B.npy.
"""
import json, os, sys, time
import numpy as np
import scipy.linalg as sl
import faiss
from implicit.als import AlternatingLeastSquares
import common

RATINGS, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
ALS_SEEDS = [0, 1, 2]
KM_SEEDS = [0, 1, 2]
NLIST = 100
NPROBES = [1, 2, 4, 8, 16, 32, 64, 100]
KS = [10, 50, 100, 200, 500, 1000]
E2E_NPROBES = [1, 4, 16, 100]
E2E_KS = [10, 50, 100, 200, 500, 1000]
N_EVAL = 10000
CHUNK = 1000
LAM = 200.0
faiss.omp_set_num_threads(2)

train, seen, heldout = common.load(RATINGS)
n_users, n_items = train.shape
ev = common.eval_users(heldout, N_EVAL, seed=1)
h_ev = heldout[ev]
out = {"n_users": n_users, "n_items": n_items, "train_positives": int(train.nnz),
       "eval_users": len(ev), "nlist": NLIST, "nprobes": NPROBES, "ks": KS,
       "e2e_nprobes": E2E_NPROBES, "e2e_ks": E2E_KS, "ease_lambda": LAM, "runs": []}

# ---- EASE (Steck 2019): B = I - P diagMat(1/diag(P)), P = (X^T X + lam I)^-1, diag(B)=0
t = time.time()
G = (train.T @ train).toarray().astype(np.float32)
G[np.diag_indices_from(G)] += LAM
P = sl.inv(G, overwrite_a=True, check_finite=False)
del G
B = P / (-np.diag(P))
B[np.diag_indices_from(B)] = 0
del P
out["ease_fit_seconds"] = time.time() - t
np.save(os.path.join(OUT, "ease_B.npy"), B)
ease_rank_full = np.empty(len(ev), np.int64)  # rank of held-out under full-catalog EASE
ease_scores = []  # per chunk, filtered EASE scores of eval users (kept for reranking)
for c0 in range(0, len(ev), CHUNK):
    uu = ev[c0:c0 + CHUNK]
    S = np.asarray(train[uu] @ B, dtype=np.float32)
    S[seen[uu].nonzero()] = -np.inf
    hs = S[np.arange(len(uu)), heldout[uu]]
    ease_rank_full[c0:c0 + CHUNK] = (S > hs[:, None]).sum(1)
    ease_scores.append(S)
out["ease_hit"] = {k: float((ease_rank_full < k).mean()) for k in KS}
print("EASE", out["ease_fit_seconds"], out["ease_hit"], flush=True)

for s in ALS_SEEDS:
    t = time.time()
    m = AlternatingLeastSquares(factors=64, regularization=0.1, alpha=5.0, iterations=15,
                                random_state=s, num_threads=2, calculate_training_loss=False)
    m.fit(train, show_progress=False)
    fit_s = time.time() - t
    U = np.ascontiguousarray(m.user_factors, dtype=np.float32)
    V = np.ascontiguousarray(m.item_factors, dtype=np.float32)
    np.savez(os.path.join(OUT, f"als_seed{s}.npz"), U=U, V=V)

    # exact search, seen items filtered
    topK = np.empty((len(ev), max(KS)), np.int64)
    als_rank = np.empty(len(ev), np.int64)
    above_mask_chunks = []  # bool [chunk, items]: unseen items scoring above the held-out item
    for c0 in range(0, len(ev), CHUNK):
        uu = ev[c0:c0 + CHUNK]
        S = U[uu] @ V.T
        S[seen[uu].nonzero()] = -np.inf
        hs = S[np.arange(len(uu)), heldout[uu]]
        above = S > hs[:, None]
        als_rank[c0:c0 + CHUNK] = above.sum(1)
        above_mask_chunks.append(above)
        part = np.argpartition(-S, max(KS), axis=1)[:, :max(KS)]
        order = np.argsort(-np.take_along_axis(S, part, 1), axis=1, kind="stable")
        topK[c0:c0 + CHUNK] = np.take_along_axis(part, order, 1)
    run = {"als_seed": s, "als_fit_seconds": fit_s,
           "exact_hit": {k: float((als_rank < k).mean()) for k in KS}, "ivf": []}
    print("ALS", s, fit_s, run["exact_hit"], flush=True)

    for km in KM_SEEDS:
        q = faiss.IndexFlatIP(64)
        ivf = faiss.IndexIVFFlat(q, 64, NLIST, faiss.METRIC_INNER_PRODUCT)
        ivf.cp.seed = km
        ivf.train(V)
        ivf.add(V)
        C = ivf.quantizer.reconstruct_n(0, NLIST)
        _, a = ivf.quantizer.search(V, 1)
        a = a[:, 0]
        sizes = np.bincount(a, minlength=NLIST)
        # check against faiss's own lists
        assert all(ivf.invlists.list_size(l) == sizes[l] for l in range(NLIST))
        CS = U[ev] @ C.T
        porder = np.argsort(-CS, axis=1, kind="stable")
        prank = np.empty_like(porder)
        np.put_along_axis(prank, porder, np.arange(NLIST)[None, :].repeat(len(ev), 0), 1)
        scanned = {p: float(np.take_along_axis(sizes[None, :].repeat(len(ev), 0), porder[:, :p], 1).sum(1).mean()) for p in NPROBES}
        item_prank = np.take_along_axis(prank, a[topK], 1)  # probe rank of each exact top item's list
        rec = {p: {k: float((item_prank[:, :k] < p).mean()) for k in KS} for p in NPROBES}
        # held-out reaches IVF top-k iff its list is probed and < k probed unseen items score above it
        cnt = np.zeros((len(ev), NLIST), np.int64)
        for ci, c0 in enumerate(range(0, len(ev), CHUNK)):
            ab = above_mask_chunks[ci]
            for l in range(NLIST):
                cnt[c0:c0 + CHUNK, l] = ab[:, a == l].sum(1)
        h_prank = prank[np.arange(len(ev)), a[h_ev]]
        hit = {}
        for p in NPROBES:
            probed = prank < p
            n_above = (cnt * probed).sum(1)
            hit[p] = {k: float(((h_prank < p) & (n_above < k)).mean()) for k in KS}
        r = {"km_seed": km, "list_sizes_min": int(sizes.min()), "list_sizes_max": int(sizes.max()),
             "scanned": scanned, "recall_vs_exact": rec, "heldout_hit": hit}
        # cross-check numpy IVF against faiss IVF search, unfiltered, 200 users, nprobe 8, k 100
        ivf.nprobe = 8
        _, I = ivf.search(U[ev[:200]], 100)
        S = U[ev[:200]] @ V.T
        mism = 0
        for j in range(200):
            probed = np.isin(a, porder[j, :8])
            sc = np.where(probed, S[j], -np.inf)
            mine = set(np.argsort(-sc)[:100].tolist())
            mism += len(mine ^ set(I[j].tolist()))
        r["faiss_crosscheck_mismatches"] = int(mism)
        # end-to-end: IVF top-k candidates (seen filtered) reranked by EASE, hit@10
        if km == KM_SEEDS[0]:
            e2e = {}
            for p in E2E_NPROBES:
                e2e[p] = {}
                hits = {k: 0 for k in E2E_KS}
                for ci, c0 in enumerate(range(0, len(ev), CHUNK)):
                    uu = ev[c0:c0 + CHUNK]
                    S = U[uu] @ V.T
                    S[seen[uu].nonzero()] = -np.inf
                    S[prank[c0:c0 + CHUNK][:, a] >= p] = -np.inf
                    kk = max(E2E_KS)
                    part = np.argpartition(-S, kk, axis=1)[:, :kk]
                    order = np.argsort(-np.take_along_axis(S, part, 1), axis=1, kind="stable")
                    cand = np.take_along_axis(part, order, 1)
                    valid = np.isfinite(np.take_along_axis(S, cand, 1))
                    E = ease_scores[ci]
                    hu = heldout[uu]
                    eh = E[np.arange(len(uu)), hu]
                    ec = np.take_along_axis(E, cand, 1)
                    for k in E2E_KS:
                        inc = ((cand[:, :k] == hu[:, None]) & valid[:, :k]).any(1)
                        beat = ((ec[:, :k] > eh[:, None]) & valid[:, :k]).sum(1)
                        hits[k] += int((inc & (beat < 10)).sum())
                e2e[p] = {k: hits[k] / len(ev) for k in E2E_KS}
            r["e2e_ease_hit10"] = e2e
            print("E2E", s, e2e, flush=True)
        run["ivf"].append(r)
        print("IVF", s, km, {p: rec[p][100] for p in NPROBES}, "mism", mism, flush=True)
    out["runs"].append(run)
    del above_mask_chunks
    json.dump(out, open(os.path.join(OUT, "quality.json"), "w"), indent=1)
print("done", flush=True)
