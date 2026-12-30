"""Where a two-stage recommender loses a reader's next book, on goodbooks-10k.

For 10,000 test readers the last liked book is hidden. Two hundred (or 50, or
1,000) candidates are picked by cheap sources, a ranker orders them, ten are
shown. The script records, for every reader, whether the hidden book survived
retrieval and what place the ranker gave it.

Sources   als      64-dimensional ALS, dot product
          recent   cosine item neighbours (100 per book) of what the reader
                   liked, each book counting half as much as the one two later
          pop      likes in the training data
Rankers   ease     EASE, lambda 200
          trained  LightGBM LambdaRank on the four scores and the length of the
                   history, fitted on 6,000 other readers

Three runs: each has its own ALS seed, training readers and LightGBM seed.

Usage: python pipeline.py RATINGS_CSV WORK_DIR RESULTS_DIR SEED [FACTORS]
SEED is 0, 1 or 2. WORK_DIR gets large files (about 1 GB), RESULTS_DIR gets
pipeline-SEED.json. With FACTORS (256 in the note) only the two sets of 200 with
and without the recent source are run, as a check with a stronger ALS model, and
the results go to pipeline-SEED-FACTORS.json.
"""
import json, os, sys
import numpy as np
import scipy.linalg as sl
import scipy.sparse as sp
import lightgbm as lgb
from implicit.als import AlternatingLeastSquares
import common

RATINGS, WORK, OUT = sys.argv[1:4]
seed = int(sys.argv[4])
factors = int(sys.argv[5]) if len(sys.argv) > 5 else 64
check = factors != 64
tag = f"{seed}-{factors}" if check else f"{seed}"
os.makedirs(WORK, exist_ok=True)
N_TRAIN, CHUNK, HALF = 6000, 500, 2.0
QUOTAS = [10, 25, 100, 150, 200]  # 0 and 50 are the sets als,200 and pop,200 / recent,200

train, seen, held = common.load(RATINGS)
nu, ni = train.shape
ev = common.eval_users(held, 10000, seed=1)
pop = np.asarray(train.sum(0)).ravel().astype(np.float32)


def cached(name, make):
    p = os.path.join(WORK, name)
    if not os.path.exists(p):
        np.save(p, make())
    return np.load(p, mmap_mode="r")


def ease():
    G = (train.T @ train).toarray().astype(np.float32)
    G[np.diag_indices_from(G)] += 200
    P = sl.inv(G, overwrite_a=True, check_finite=False)
    B = P / (-np.diag(P))
    np.fill_diagonal(B, 0)
    return B.astype(np.float32)


def neighbours():
    C = (train.T @ train).toarray().astype(np.float32)
    d = 1 / np.sqrt(np.maximum(np.diag(C), 1))
    np.fill_diagonal(C, 0)
    C *= d[:, None] * d[None, :]
    C[C < np.partition(C, -100, axis=1)[:, -100][:, None]] = 0
    return C


B = cached("ease_B.npy", ease)
K = sp.csr_matrix(np.array(cached("K100.npy", neighbours)))
print("models ready", flush=True)

# likes of each reader in file order, the hidden one last
a = np.loadtxt(RATINGS, delimiter=",", skiprows=1, dtype=np.int32)
pos = np.nonzero(a[:, 2] >= 4)[0]
pos = pos[np.argsort(a[pos, 0], kind="stable")]
lu, li = a[pos, 0] - 1, a[pos, 1] - 1
start, end = np.searchsorted(lu, np.arange(nu)), np.searchsorted(lu, np.arange(nu), side="right")
del a


def recency_rows(us):
    r, c, w = [], [], []
    for q, x in enumerate(us):
        s = li[start[x]:end[x] - 1]
        r += [q] * len(s); c += s.tolist(); w += (0.5 ** (np.arange(len(s))[::-1] / HALF)).tolist()
    return sp.csr_matrix((np.array(w, np.float32), (r, c)), shape=(len(us), ni))


def top(S, k):
    p = np.argpartition(-S, k, axis=1)[:, :k]
    return np.take_along_axis(p, np.argsort(-np.take_along_axis(S, p, 1), axis=1, kind="stable"), 1)


def blend(first, second, k, q):
    """k candidates: the first k-q of one source, then the best q of the other not yet in."""
    m = np.zeros(ni, bool)
    m[first[:k - q]] = True
    rest = second[~m[second]][:q]
    m[rest] = True
    return m


SETS = {}
for k in (50, 200, 1000):
    SETS[f"als,{k}"] = ("pop", k, 0)
    SETS[f"pop,{k}"] = ("pop", k, k // 4)
    SETS[f"recent,{k}"] = ("recent", k, k // 4)
for src in ("pop", "recent"):
    for q in QUOTAS:
        SETS[f"{src}-q{q}"] = (src, 200, q)
if check:
    SETS = {n: SETS[n] for n in ("als,200", "recent,200")}


def collect(us, U, V, with_all, rng):
    """Features of every candidate any set uses, and per-set membership."""
    F, Y, G, M, A, ra = [], [], [], [], [], {"als": [], "recent": [], "pop": [], "ease": []}
    for c in range(0, len(us), CHUNK):
        x = us[c:c + CHUNK]
        S = np.stack([U[x] @ V.T, np.asarray(train[x] @ B, np.float32),
                      (recency_rows(x) @ K).toarray(), np.tile(pop, (len(x), 1))]).astype(np.float32)
        r, cc = seen[x].nonzero()
        S[:, r, cc] = -np.inf
        h = held[x]
        for n, s in (("als", 0), ("ease", 1), ("recent", 2), ("pop", 3)):
            hs = S[s][np.arange(len(x)), h][:, None]
            ra[n].append((S[s] > hs).sum(1))
        lists = {"als": top(S[0], 1000), "recent": top(S[2], 1100), "pop": top(S[3], 1100)}
        # EASE order inside each set needs no training
        for q in range(len(x)):
            ms = np.stack([blend(lists["als"][q], lists[src][q], k, n) for src, k, n in SETS.values()])
            use = ms.any(0)
            if with_all is not None:  # a random sample of the whole catalogue too
                extra = np.zeros(ni, bool)
                extra[rng.choice(ni, with_all, replace=False)] = True
                extra[h[q]] = True
                extra &= np.isfinite(S[0][q])
                use |= extra
            ids = np.nonzero(use)[0]
            F.append(np.column_stack([S[:, q, ids].T, np.full(len(ids), end[x[q]] - start[x[q]], np.float32)]))
            Y.append(ids == h[q]); G.append(len(ids)); M.append(ms[:, ids].T)
            if with_all is not None:
                A.append(extra[ids])
    return np.vstack(F), np.concatenate(Y), np.array(G), np.vstack(M), (np.concatenate(A) if A else None), {n: np.concatenate(v) for n, v in ra.items()}


def fit(F, Y, idx, n, flag, seed):
    has = np.bincount(idx[flag & Y], minlength=n) > 0  # a list without the book teaches nothing
    f = flag & has[idx]
    g = np.bincount(idx[f], minlength=n)
    m = lgb.LGBMRanker(n_estimators=150, num_leaves=15, learning_rate=0.05, min_child_samples=50,
                       verbose=-1, n_jobs=2, random_state=seed)
    m.fit(F[f], Y[f].astype(int), group=g[g > 0])
    return m


def place(score, flag, Y, idx, n):
    """0-based place of the hidden book among the flagged candidates, -1 if absent."""
    s = np.where(flag, score, -np.inf)
    hs = np.full(n, np.inf)
    hs[idx[Y & flag]] = s[Y & flag]
    p = np.bincount(idx, weights=s > hs[idx], minlength=n).astype(int)
    p[np.isinf(hs)] = -1
    return p


f = os.path.join(WORK, f"als{tag}.npz")
if not os.path.exists(f):
    m = AlternatingLeastSquares(factors=factors, regularization=0.1, alpha=5.0, iterations=15,
                                random_state=seed, num_threads=2)
    m.fit(train, show_progress=False)
    np.savez(f, U=np.array(m.user_factors), V=np.array(m.item_factors))
z = np.load(f); U, V = z["U"], z["V"]
rng = np.random.default_rng(100 + seed)
tr = np.sort(rng.choice(np.setdiff1d(np.nonzero(held >= 0)[0], ev), N_TRAIN, replace=False))
F, Y, G, M, A, _ = collect(tr, U, V, 500, rng)
idx = np.repeat(np.arange(len(G)), G)
models = {n: fit(F, Y, idx, len(G), M[:, j], seed) for j, n in enumerate(SETS)}
if not check:
    models["all"] = fit(F, Y, idx, len(G), A, seed)
del F, Y, M, A
print("seed", seed, "rankers fitted", flush=True)
F, Y, G, M, _, ranks = collect(ev, U, V, None, rng)
n = len(ev); idx = np.repeat(np.arange(n), G)
run, places = {"seed": seed, "sets": {}}, {}
for j, name in enumerate(SETS):
    e = place(F[:, 1], M[:, j], Y, idx, n)
    t = place(models[name].predict(F), M[:, j], Y, idx, n)
    places[name + "/ease"], places[name + "/trained"] = e, t
    run["sets"][name] = {"recall": float((e >= 0).mean()),
                         "ease": float(((e >= 0) & (e < 10)).mean()),
                         "trained": float(((t >= 0) & (t < 10)).mean())}
    print(seed, name, {k: round(v, 4) for k, v in run["sets"][name].items()}, flush=True)
del F, Y, M
if check:
    run.update(factors=factors, als_alone=float((ranks["als"] < 10).mean()))
    json.dump(run, open(os.path.join(OUT, f"pipeline-{tag}.json"), "w"), indent=1)
    sys.exit()
# every unseen book, no retrieval at all
hit = 0
for c in range(0, n, 250):
    x = ev[c:c + 250]
    S = np.stack([U[x] @ V.T, np.asarray(train[x] @ B, np.float32), (recency_rows(x) @ K).toarray(),
                  np.tile(pop, (len(x), 1)), np.repeat((end[x] - start[x])[:, None], ni, 1)], axis=2)
    p = models["all"].predict(S.reshape(-1, 5).astype(np.float32)).reshape(len(x), ni)
    p[seen[x].nonzero()] = -np.inf
    hit += ((p > p[np.arange(len(x)), held[x]][:, None]).sum(1) < 10).sum()
run["all"] = {"trained": hit / n, "ease": float((ranks["ease"] < 10).mean()),
              "recent_alone": float((ranks["recent"] < 10).mean()), "als_alone": float((ranks["als"] < 10).mean())}
print(seed, "all", run["all"], flush=True)
np.savez_compressed(os.path.join(WORK, f"places{seed}.npz"), ev=ev, held=held[ev],
                    **{"rank_" + k: v for k, v in ranks.items()}, **{k.replace("/", "__"): v for k, v in places.items()})
run.update(readers=n, train_readers=N_TRAIN, definition={k: list(v) for k, v in SETS.items()})
json.dump(run, open(os.path.join(OUT, f"pipeline-{seed}.json"), "w"), indent=1)
