"""Two-tower (ID-embedding) retrieval trained with full softmax or in-batch softmax,
with and without the logQ sampling-bias correction of Yi et al. (2019).

Data: goodbooks-10k ratings.csv (github.com/zygmuntz/goodbooks-10k, commit 6dd165b).
The file is sorted by time (dataset README). Ratings >= 4 are positives. A random
subset of users (seeded, fixed across runs) is kept. Each kept user's last positive in
file order is the test item; with --val the second-to-last positive is the validation
item instead (and the last positive is dropped entirely), for hyperparameter choice.

  python twotower.py ratings.csv --mode full    --seed 0 --out res/full-s0.npz
  python twotower.py ratings.csv --mode inbatch --batch 256 --logq --seed 0 --out ...

Each run writes the held-out item's rank (1 = top) among all items not rated by the
user in training, per evaluation user, plus the share of top-K slots per popularity
bucket for K in KS.
"""
import argparse, json, time
import numpy as np

N_USERS_KEEP = 6000
USER_SEED = 12345
KS = (1, 2, 5, 10, 20, 50, 100, 200)
REPORT_KS = (10, 50, 200)


def load(path, val=False):
    a = np.loadtxt(path, delimiter=",", skiprows=1, dtype=np.int32)
    u, i, r = a[:, 0] - 1, a[:, 1] - 1, a[:, 2]
    n_items = int(i.max()) + 1
    rng = np.random.default_rng(USER_SEED)
    keep_users = np.sort(rng.choice(int(u.max()) + 1, N_USERS_KEEP, replace=False))
    remap = np.full(int(u.max()) + 1, -1, np.int64)
    remap[keep_users] = np.arange(N_USERS_KEEP)
    m = remap[u] >= 0
    u, i, r = remap[u[m]], i[m], r[m]
    order = np.arange(len(u))  # file order = time order
    pos_idx = order[r >= 4]
    # per-user list of positive row indices in time order
    pu = u[pos_idx]
    srt = np.argsort(pu, kind="stable")
    pos_sorted = pos_idx[srt]
    starts = np.searchsorted(pu[srt], np.arange(N_USERS_KEEP))
    ends = np.searchsorted(pu[srt], np.arange(N_USERS_KEEP), side="right")
    npos = ends - starts
    drop = np.zeros(len(u), bool)
    held = np.full(N_USERS_KEEP, -1, np.int64)
    need = 3 if val else 2
    ok = npos >= need
    last = pos_sorted[ends[ok] - 1]
    if val:
        second = pos_sorted[ends[ok] - 2]
        held[ok] = i[second]
        drop[last] = True
        drop[second] = True
    else:
        held[ok] = i[last]
        drop[last] = True
    tr = ~drop & (r >= 4)
    train_u, train_i = u[tr], i[tr]
    seen_u, seen_i = u[~drop], i[~drop]
    return dict(train_u=train_u, train_i=train_i, seen_u=seen_u, seen_i=seen_i,
                held=held, n_users=N_USERS_KEEP, n_items=n_items)


def buckets(counts):
    """0 = head, 1 = torso, 2 = tail: most popular items holding the first third of
    training positives, the next third, and the rest."""
    order = np.argsort(-counts, kind="stable")
    cum = np.cumsum(counts[order]) / counts.sum()
    b = np.empty(len(counts), np.int8)
    b[order] = np.where(cum <= 1 / 3, 0, np.where(cum <= 2 / 3, 1, 2))
    return b


class LazyAdam:
    """Adam that updates only the rows present in a step (as in TF's LazyAdam)."""

    def __init__(self, shape, lr, b1=0.9, b2=0.999, eps=1e-8):
        self.m = np.zeros(shape, np.float32)
        self.v = np.zeros(shape, np.float32)
        self.t = 0
        self.lr, self.b1, self.b2, self.eps = lr, b1, b2, eps

    def step(self, W, rows, g):
        self.t += 1
        m, v = self.m[rows], self.v[rows]
        m = self.b1 * m + (1 - self.b1) * g
        v = self.b2 * v + (1 - self.b2) * g * g
        self.m[rows], self.v[rows] = m, v
        lr = self.lr * np.sqrt(1 - self.b2 ** self.t) / (1 - self.b1 ** self.t)
        W[rows] -= lr * m / (np.sqrt(v) + self.eps)


def scatter(idx, g, n_rows):
    """Sum rows of g that share an index; returns (unique rows, summed grads)."""
    uniq, inv = np.unique(idx, return_inverse=True)
    out = np.zeros((len(uniq), g.shape[1]), np.float32)
    np.add.at(out, inv, g)
    return uniq, out


def train(data, mode, batch, logq, seed, dim, epochs, lr, l2, freq="exact", trace=False, start=None):
    rng = np.random.default_rng(seed)
    nu, ni = data["n_users"], data["n_items"]
    U = (rng.standard_normal((nu, dim)) * 0.1).astype(np.float32)
    V = (rng.standard_normal((ni, dim)) * 0.1).astype(np.float32)
    oU, oV = LazyAdam(U.shape, lr), LazyAdam(V.shape, lr)
    tu, ti = data["train_u"], data["train_i"]
    counts = np.bincount(ti, minlength=ni).astype(np.float64)
    logp_exact = np.log(np.maximum(counts, 1) / counts.sum()).astype(np.float32)
    # streaming estimator of Yi et al. (2019), Algorithm 2, one hash array (identity hash)
    A = np.zeros(ni)
    # The first guess of the steps between two sightings, for every item. With all items
    # equally likely it is ni / batch. The first runs of this grid used ni itself.
    Bdelta = np.full(ni, float(start or ni / batch))
    alpha, step = 0.01, 0
    P = len(tu)
    for ep in range(epochs):
        perm = rng.permutation(P)
        for s in range(0, P - batch + 1, batch):
            b = perm[s:s + batch]
            bu, bi = tu[b], ti[b]
            Ub = U[bu]
            if mode == "full":
                S = Ub @ V.T
                S -= S.max(1, keepdims=True)
                E = np.exp(S, out=S)
                E /= E.sum(1, keepdims=True)
                E[np.arange(batch), bi] -= 1.0
                E /= batch
                gU = E @ V
                gV = E.T @ Ub
                rowsV = np.arange(ni)
            else:
                Vb = V[bi]
                S = Ub @ Vb.T
                if logq:
                    if freq == "exact":
                        lp = logp_exact[bi]
                    else:
                        step += 1
                        # update estimates with this batch, then read them
                        for it in bi:  # sequential by definition
                            Bdelta[it] = (1 - alpha) * Bdelta[it] + alpha * (step - A[it]) if A[it] > 0 else Bdelta[it]
                            A[it] = step
                        lp = (-np.log(Bdelta[bi])).astype(np.float32)
                    S = S - lp[None, :]
                # accidental hits: the same item as another row's positive
                hit = bi[None, :] == bi[:, None]
                np.fill_diagonal(hit, False)
                S[hit] = -np.inf
                S -= S.max(1, keepdims=True)
                E = np.exp(S)
                E /= E.sum(1, keepdims=True)
                E[np.arange(batch), np.arange(batch)] -= 1.0
                E /= batch
                gU = E @ Vb
                gVb = E.T @ Ub
                rowsV, gV = scatter(bi, gVb, ni)
            rowsU, gU = scatter(bu, gU, nu)
            gU += l2 * U[rowsU]
            gV += l2 * V[rowsV]
            oU.step(U, rowsU, gU)
            oV.step(V, rowsV, gV)
        if trace:
            _, rk, _, _, _ = evaluate(data, U, V, counts, max_users=1500)
            print(f"epoch {ep + 1}: recall@50 {(rk <= 50).mean():.4f} recall@200 {(rk <= 200).mean():.4f}", flush=True)
    return U, V, counts


def evaluate(data, U, V, counts, max_users=None):
    held = data["held"]
    users = np.nonzero(held >= 0)[0][:max_users]
    bk = buckets(counts)
    seen = {}
    su, si = data["seen_u"], data["seen_i"]
    o = np.argsort(su, kind="stable")
    su, si = su[o], si[o]
    st = np.searchsorted(su, users)
    en = np.searchsorted(su, users, side="right")
    ranks = np.empty(len(users), np.int32)
    share = np.zeros((len(KS), 3))
    topk_b = np.zeros((len(users), len(KS), 3), np.uint8)
    for c in range(0, len(users), 500):
        us = users[c:c + 500]
        S = U[us] @ V.T
        for k, uu in enumerate(us):
            S[k, si[st[c + k]:en[c + k]]] = -np.inf
        tgt = S[np.arange(len(us)), held[us]]
        ranks[c:c + len(us)] = (S > tgt[:, None]).sum(1) + 1
        top = np.argpartition(-S, max(KS), axis=1)[:, :max(KS)]
        ts = np.take_along_axis(S, top, 1)
        top = np.take_along_axis(top, np.argsort(-ts, 1), 1)
        tb = bk[top]
        for a, K in enumerate(KS):
            for j in range(3):
                topk_b[c:c + len(us), a, j] = (tb[:, :K] == j).sum(1)
            share[a] += np.bincount(tb[:, :K].ravel(), minlength=3)
    share /= share.sum(1, keepdims=True)
    return users, ranks, bk, share, topk_b


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("ratings")
    ap.add_argument("--mode", choices=["full", "inbatch"], required=True)
    ap.add_argument("--batch", type=int, default=256)
    ap.add_argument("--logq", action="store_true")
    ap.add_argument("--freq", choices=["exact", "stream"], default="exact")
    ap.add_argument("--start", type=float, help="first guess of the streaming estimate, in steps (default: items / batch)")
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--dim", type=int, default=32)
    ap.add_argument("--epochs", type=int, default=8)
    ap.add_argument("--lr", type=float, default=0.005)
    ap.add_argument("--l2", type=float, default=0.0)
    ap.add_argument("--val", action="store_true")
    ap.add_argument("--trace", action="store_true", help="evaluate after every epoch")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    data = load(a.ratings, val=a.val)
    t0 = time.time()
    U, V, counts = train(data, a.mode, a.batch, a.logq, a.seed, a.dim, a.epochs, a.lr, a.l2, a.freq, a.trace, a.start)
    t1 = time.time()
    users, ranks, bk, share, topk_b = evaluate(data, U, V, counts)
    hb = bk[data["held"][users]]
    summ = dict(vars(a), train_s=round(t1 - t0, 1), n_eval=int(len(users)),
                n_train_pos=int(len(data["train_u"])))
    for K in REPORT_KS:
        summ[f"recall@{K}"] = float((ranks <= K).mean())
        summ[f"recall@{K}_by_bucket"] = [float((ranks[hb == j] <= K).mean()) for j in range(3)]
    summ["topk_share_by_bucket"] = {str(K): share[a_].round(4).tolist() for a_, K in enumerate(KS)}
    summ["heldout_share_by_bucket"] = np.bincount(hb, minlength=3).tolist()
    np.savez_compressed(a.out, users=users, ranks=ranks, bucket=bk, held_bucket=hb, topk_buckets=topk_b,
                        item_norm=np.linalg.norm(V, axis=1).astype(np.float32), counts=counts)
    with open(a.out.replace(".npz", ".json"), "w") as f:
        json.dump(summ, f, indent=1)
    print(json.dumps({k: summ[k] for k in summ if k.startswith("recall") or k in ("train_s", "topk_share_by_bucket")}))


if __name__ == "__main__":
    main()
