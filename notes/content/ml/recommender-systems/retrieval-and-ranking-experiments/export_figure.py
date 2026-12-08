"""Data for the IVF figure (ivf-figure.json) and an independent numpy check of
what the figure computes (figure-check.json).

Usage: python export_figure.py RATINGS_CSV BOOKS_CSV OUT_DIR CONTENT_DIR
Needs OUT_DIR/als_seed0.npz from run_quality.py.

For each of Q users the figure gets: the order in which IVF probes the 100
lists (by centroid inner product), the list of each of the exact top-200 unseen
items, and, per list, how many unseen items score above the user's held-out
book (capped at 255). That is enough to compute, for any nprobe and k <= 200,
recall@k against exact search and whether the held-out book is among the IVF
top-k, because IVFFlat scores every vector in the probed lists exactly.
"""
import base64, csv, json, os, sys
import numpy as np
import faiss
import common

RATINGS, BOOKS, OUT, CONTENT = sys.argv[1:5]
Q, KMAX, NLIST = 128, 200, 100
KS = [10, 50, 100, 200]
CHECK_P = [1, 2, 4, 8, 16, 32, 64, 100]
faiss.omp_set_num_threads(2)

train, seen, heldout = common.load(RATINGS)
ev = common.eval_users(heldout, 10000, seed=1)
users = np.sort(np.random.default_rng(2).choice(ev, Q, replace=False))
z = np.load(os.path.join(OUT, "als_seed0.npz"))
U, V = z["U"], z["V"]
ivf = faiss.IndexIVFFlat(faiss.IndexFlatIP(64), 64, NLIST, faiss.METRIC_INNER_PRODUCT)
ivf.cp.seed = 0
ivf.train(V); ivf.add(V)
C = ivf.quantizer.reconstruct_n(0, NLIST)
a = ivf.quantizer.search(V, 1)[1][:, 0]
sizes = np.bincount(a, minlength=NLIST)

titles = {}
with open(BOOKS, newline="", encoding="utf-8") as f:
    for row in csv.DictReader(f):
        titles[int(row["book_id"]) - 1] = row["title"]

S = U[users] @ V.T
S[seen[users].nonzero()] = -np.inf
order = np.argsort(-(U[users] @ C.T), axis=1, kind="stable")
top = np.argsort(-S, axis=1, kind="stable")[:, :KMAX]
h = heldout[users]
hs = S[np.arange(Q), h]
above = np.zeros((Q, NLIST), np.int64)
for l in range(NLIST):
    above[:, l] = (S[:, a == l] > hs[:, None]).sum(1)

b64 = lambda x: base64.b64encode(np.asarray(x, np.uint8).tobytes()).decode()
data = {
    "source": "goodbooks-10k, implicit ALS d=64 (seed 0), faiss IVFFlat inner product, nlist=100 (k-means seed 0)",
    "nItems": int(V.shape[0]), "nlist": NLIST, "kmax": KMAX, "ks": KS, "users": Q,
    "sizes": sizes.tolist(),
    "order": b64(order), "top": b64(a[top]), "hList": a[h].tolist(),
    "hAbove": b64(np.minimum(above, 255)),
    "titles": [titles[int(i)] for i in h],
}
json.dump(data, open(os.path.join(CONTENT, "ivf-figure.json"), "w"), separators=(",", ":"))

# independent check: run IVF search on the vectors themselves
check = {"ps": CHECK_P, "ks": KS, "found": {}, "held": {}, "scanned": {}, "exactHeld": {}}
for p in CHECK_P:
    probed = np.zeros((Q, V.shape[0]), bool)
    for j in range(Q):
        probed[j] = np.isin(a, order[j, :p])
    check["scanned"][p] = [int(sizes[order[j, :p]].sum()) for j in range(Q)]
    Sp = np.where(probed, S, -np.inf)
    cand = np.argsort(-Sp, axis=1, kind="stable")
    for k in KS:
        c = cand[:, :k]
        ok = np.isfinite(np.take_along_axis(Sp, c, 1))
        found = [len(set(c[j][ok[j]].tolist()) & set(top[j, :k].tolist())) for j in range(Q)]
        held = [bool((c[j][ok[j]] == h[j]).any()) for j in range(Q)]
        check["found"][f"{p},{k}"] = found
        check["held"][f"{p},{k}"] = held
for k in KS:
    check["exactHeld"][k] = [bool(h[j] in set(top[j, :k].tolist())) for j in range(Q)]
json.dump(check, open(os.path.join(CONTENT, "figure-check.json"), "w"), separators=(",", ":"))
print("sizes", sizes.min(), sizes.max(), "json bytes", os.path.getsize(os.path.join(CONTENT, "ivf-figure.json")))
for k in KS:
    print(k, {p: round(float(np.mean(check["found"][f"{p},{k}"])) / k, 3) for p in CHECK_P},
          "held", {p: float(np.mean(check["held"][f"{p},{k}"])) for p in CHECK_P}, "exact", float(np.mean(check["exactHeld"][k])))
