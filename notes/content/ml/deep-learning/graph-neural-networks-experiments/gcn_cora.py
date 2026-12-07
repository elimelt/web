"""Train the two-layer GCN of Kipf and Welling (ICLR 2017) on Cora with the
Planetoid split, in NumPy, beside an MLP that ignores edges, a GCN on a
degree-preserving random rewiring of the graph, deeper GCNs with and without
residual connections, and SGC-style propagation without weights.

This is the experiment behind the "Graph Neural Networks" note. It also
exports the trained GCN's weights and a few small real subgraphs for the
note's in-browser figure, which replays the same forward pass in JavaScript.

Data: the eight ind.cora.* files from the Planetoid authors' repository,
https://github.com/kimiyoung/planetoid/tree/master/data (the files the GCN
reference code loads). They are Python 2 pickles; they are read with an
unpickler that only admits the scipy/numpy/collections classes they contain.

Run from notes/ (a two-layer run of 200 epochs takes about 0.6 CPU seconds):

    mkdir -p work/notebook-data/planetoid && cd work/notebook-data/planetoid
    for f in x y tx ty allx ally graph test.index; do
      curl -sSfLO https://raw.githubusercontent.com/kimiyoung/planetoid/master/data/ind.cora.$f
    done
    cd -
    OPENBLAS_NUM_THREADS=1 python3 content/ml/deep-learning/graph-neural-networks-experiments/gcn_cora.py \
        --data work/notebook-data/planetoid main      # GCN, MLP, rewired GCN, hop ablation, figure export
    ... same ... depth                                # accuracy against depth, plain and residual
    ... same ... depth-full                           # the same without early stopping, 5 seeds
    ... same ... sgc                                  # S^k X with a linear classifier, k = 0..256
"""

from __future__ import annotations

import argparse
import collections
import hashlib
import json
import pickle
import platform
import sys
import time
from pathlib import Path

import numpy as np
import scipy
import scipy.sparse as sp

HERE = Path(__file__).resolve().parent

# Kipf and Welling, section 5.2: hyperparameters tuned on Cora.
HIDDEN = 16
DROPOUT = 0.5
WEIGHT_DECAY = 5e-4  # on the first layer's weights, times sum(W^2)/2, as in the reference code
LR = 0.01
EPOCHS = 200
PATIENCE = 10


# ---------------------------------------------------------------- data

class _Restricted(pickle.Unpickler):
    """Admit only the globals the Planetoid pickles use."""

    def find_class(self, module, name):
        allowed = {
            ("numpy", "ndarray"): np.ndarray,
            ("numpy", "dtype"): np.dtype,
            ("scipy.sparse.csr", "csr_matrix"): sp.csr_matrix,
            ("collections", "defaultdict"): collections.defaultdict,
            ("__builtin__", "list"): list,
        }
        if (module, name) == ("numpy.core.multiarray", "_reconstruct"):
            from numpy._core.multiarray import _reconstruct
            return _reconstruct
        if (module, name) in allowed:
            return allowed[(module, name)]
        raise pickle.UnpicklingError(f"refusing global {module}.{name}")


def _load(path: Path):
    with path.open("rb") as handle:
        return _Restricted(handle, encoding="latin1").load()


def load_cora(data: Path):
    """Mirror gcn/utils.py load_data from tkipf/gcn for dataset 'cora'."""
    obj = {n: _load(data / f"ind.cora.{n}") for n in ["x", "y", "tx", "ty", "allx", "ally", "graph"]}
    test_index = [int(line) for line in (data / "ind.cora.test.index").read_text().split()]
    test_sorted = np.sort(test_index)
    features = sp.vstack((obj["allx"], obj["tx"])).tolil()
    features[test_index, :] = features[test_sorted, :]
    labels = np.vstack((obj["ally"], obj["ty"]))
    labels[test_index, :] = labels[test_sorted, :]
    n = features.shape[0]
    rows, cols = [], []
    for i, nbrs in obj["graph"].items():
        for j in nbrs:
            rows.append(i)
            cols.append(j)
    adj = sp.coo_matrix((np.ones(len(rows)), (rows, cols)), shape=(n, n)).tocsr()
    adj = ((adj + adj.T) > 0).astype(np.float64)  # undirected, duplicates merged
    self_loops = int(adj.diagonal().sum())
    adj.setdiag(0)
    adj.eliminate_zeros()
    y = labels.argmax(1)
    idx_train = np.arange(obj["y"].shape[0])
    idx_val = np.arange(obj["y"].shape[0], obj["y"].shape[0] + 500)
    idx_test = np.asarray(test_index)
    x = sp.csr_matrix(features, dtype=np.float64)
    x = (sp.diags(1.0 / np.maximum(np.asarray(x.sum(1)).ravel(), 1.0)) @ x).tocsr()  # row-normalize, as in the paper
    sha = hashlib.sha256(b"".join((data / f"ind.cora.{n}").read_bytes()
                                  for n in ["x", "y", "tx", "ty", "allx", "ally", "graph", "test.index"])).hexdigest()
    return dict(x=x, y=y, adj=adj, train=idx_train, val=idx_val, test=idx_test,
                classes=labels.shape[1], self_loops=self_loops, sha256=sha)


def normalized(adj: sp.csr_matrix) -> sp.csr_matrix:
    """D~^-1/2 (A + I) D~^-1/2."""
    a = adj + sp.eye(adj.shape[0], format="csr")
    d = np.asarray(a.sum(1)).ravel()
    s = sp.diags(d ** -0.5)
    return (s @ a @ s).tocsr()


def rewire(adj: sp.csr_matrix, seed: int) -> sp.csr_matrix:
    """Configuration-model rewiring: shuffle edge endpoints, keep degrees
    (up to the self-loops and repeated pairs it has to drop)."""
    rng = np.random.default_rng(seed)
    u, v = sp.triu(adj, 1).nonzero()
    stubs = np.concatenate([u, v])
    rng.shuffle(stubs)
    a, b = stubs[: len(u)], stubs[len(u):]
    keep = a != b
    m = sp.coo_matrix((np.ones(keep.sum()), (a[keep], b[keep])), shape=adj.shape).tocsr()
    return ((m + m.T) > 0).astype(np.float64)


def edge_homophily(adj, y) -> float:
    u, v = sp.triu(adj, 1).nonzero()
    return float((y[u] == y[v]).mean())


# ---------------------------------------------------------------- model

def glorot(rng, fan_in, fan_out):
    r = np.sqrt(6.0 / (fan_in + fan_out))
    return rng.uniform(-r, r, size=(fan_in, fan_out))


class GCN:
    """L graph-convolution layers, no biases (the reference code's default).
    prop=None gives the MLP: the same network with A_hat replaced by I.
    residual adds H_l to the output of each hidden-to-hidden layer."""

    def __init__(self, dims, seed, prop, residual=False):
        rng = np.random.default_rng(seed)
        self.rng = rng
        self.W = [glorot(rng, a, b) for a, b in zip(dims[:-1], dims[1:])]
        self.prop = prop
        self.residual = residual
        self.m = [np.zeros_like(w) for w in self.W]
        self.v = [np.zeros_like(w) for w in self.W]
        self.t = 0

    def _p(self, z, layer, hops):
        if self.prop is None or layer >= hops:
            return z
        return self.prop @ z

    def forward(self, x, train=False, hops=None):
        """hops < L replaces A_hat by I from layer `hops` on (the hop ablation)."""
        L = len(self.W)
        hops = L if hops is None else hops
        cache = []
        h = x
        for l, w in enumerate(self.W):
            if train and sp.issparse(h):  # dropout on the nonzero features only
                mask = None
                d = h.copy()
                d.data *= (self.rng.random(d.data.shape) >= DROPOUT) / (1 - DROPOUT)
            elif train:
                mask = (self.rng.random(h.shape) >= DROPOUT) / (1 - DROPOUT)
                d = h * mask
            else:
                mask, d = None, h
            a = self._p(d @ w, l, hops)
            cache.append((h, mask, d, a))
            if l < L - 1:
                out = np.maximum(a, 0)
                if self.residual and l >= 1:
                    out = out + h
                h = out
            else:
                h = a
        return h, cache

    def loss_grad(self, x, y, idx):
        logits, cache = self.forward(x, train=True)
        z = logits[idx] - logits[idx].max(1, keepdims=True)
        p = np.exp(z)
        p /= p.sum(1, keepdims=True)
        loss = -np.log(p[np.arange(len(idx)), y[idx]]).mean() + WEIGHT_DECAY * (self.W[0] ** 2).sum() / 2
        g = np.zeros_like(logits)
        p[np.arange(len(idx)), y[idx]] -= 1
        g[idx] = p / len(idx)
        grads = [None] * len(self.W)
        L = len(self.W)
        for l in range(L - 1, -1, -1):
            h, mask, d, a = cache[l]
            da = g if l == L - 1 else g * (a > 0)
            dz = self._p(da, l, L)  # A_hat is symmetric
            grads[l] = np.asarray(d.T @ dz)
            if l > 0:
                dh = (dz @ self.W[l].T) * mask
                if self.residual and l >= 1 and l < L - 1:
                    dh = dh + g  # skip path of layer l: out = relu(...) + h
                g = dh
        grads[0] = grads[0] + WEIGHT_DECAY * self.W[0]
        return loss, grads

    def step(self, grads, b1=0.9, b2=0.999, eps=1e-8):
        self.t += 1
        for w, g, m, v in zip(self.W, grads, self.m, self.v):
            m *= b1
            m += (1 - b1) * g
            v *= b2
            v += (1 - b2) * g * g
            mh = m / (1 - b1 ** self.t)
            vh = v / (1 - b2 ** self.t)
            w -= LR * mh / (np.sqrt(vh) + eps)


def ce(logits, y, idx):
    z = logits[idx] - logits[idx].max(1, keepdims=True)
    return float(-(z[np.arange(len(idx)), y[idx]] - np.log(np.exp(z).sum(1))).mean())


def acc(logits, y, idx):
    return float((logits[idx].argmax(1) == y[idx]).mean())


def train(model, d, early_stop=True):
    """Kipf's schedule: up to 200 epochs, stop when the validation loss exceeds
    the mean of the previous 10; evaluate the final weights."""
    x, y = d["x"], d["y"]
    val_hist = []
    t0 = time.process_time()
    epoch = 0
    for epoch in range(EPOCHS):
        _, grads = model.loss_grad(x, y, d["train"])
        model.step(grads)
        logits, _ = model.forward(x)
        val_hist.append(ce(logits, y, d["val"]) + WEIGHT_DECAY * (model.W[0] ** 2).sum() / 2)
        if early_stop and epoch > PATIENCE and val_hist[-1] > np.mean(val_hist[-(PATIENCE + 1):-1]):
            break
    logits, _ = model.forward(x)
    return dict(epochs=epoch + 1, cpu_s=time.process_time() - t0, train=acc(logits, y, d["train"]),
                val=acc(logits, y, d["val"]), test=acc(logits, y, d["test"])), logits


def summary(vals):
    a = np.asarray(vals) * 100
    return dict(mean=round(float(a.mean()), 2), std=round(float(a.std(ddof=1)), 2),
                min=round(float(a.min()), 1), max=round(float(a.max()), 1), n=len(a))


def mean_cosine(m):
    u = m / np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-300)
    n = len(u)
    s = u.sum(0)
    return float((s @ s - n) / (n * (n - 1)))


def largest_component(adj):
    _, lab = sp.csgraph.connected_components(adj, directed=False)
    big = np.bincount(lab).argmax()
    return np.flatnonzero(lab == big), int(lab.max() + 1)


# ---------------------------------------------------------------- parts

def env():
    return dict(python=sys.version.split()[0], numpy=np.__version__, scipy=scipy.__version__,
                platform=platform.platform())


def part_main(d, seeds, out):
    x, y, adj = d["x"], d["y"], d["adj"]
    S = normalized(adj)
    F, C = x.shape[1], d["classes"]
    res = dict(env=env(), data=dict(nodes=int(x.shape[0]), edges=int(adj.nnz // 2), features=int(F), classes=C,
                                    planetoid_self_loops_dropped=d["self_loops"], sha256=d["sha256"],
                                    train=len(d["train"]), val=len(d["val"]), test=len(d["test"]),
                                    edge_homophily=round(edge_homophily(adj, y), 4)))
    lcc, ncomp = largest_component(adj)
    res["data"]["components"] = ncomp
    res["data"]["largest_component"] = int(len(lcc))
    deg = np.asarray(adj.sum(1)).ravel()
    res["data"]["degree"] = dict(mean=round(float(deg.mean()), 3), median=float(np.median(deg)), max=int(deg.max()))
    runs = collections.defaultdict(list)
    models = {}
    for seed in seeds:
        m = GCN([F, HIDDEN, C], seed, S)
        r, logits = train(m, d)
        runs["gcn"].append(r)
        models[seed] = (m, r)
        # hop ablation of the trained GCN: A_hat replaced by I from layer `hops` on
        for hops in (0, 1):
            lg, _ = m.forward(x, hops=hops)
            runs[f"gcn_hops{hops}"].append(dict(test=acc(lg, y, d["test"])))
        r, _ = train(GCN([F, HIDDEN, C], seed, None), d)
        runs["mlp"].append(r)
        R = rewire(adj, 1000 + seed)
        if seed == seeds[0]:
            res["data"]["rewired_edge_homophily"] = round(edge_homophily(R, y), 4)
            res["data"]["rewired_edges"] = int(R.nnz // 2)
        r, _ = train(GCN([F, HIDDEN, C], seed, normalized(R)), d)
        runs["gcn_rewired"].append(r)
        print(seed, {k: round(v[-1]["test"], 3) for k, v in runs.items()}, flush=True)
    res["runs"] = runs
    res["summary"] = {k: dict(test=summary([r["test"] for r in v]),
                              **({"epochs": [int(min(r["epochs"] for r in v)), int(max(r["epochs"] for r in v))],
                                  "cpu_s_mean": round(float(np.mean([r["cpu_s"] for r in v])), 2)}
                                 if "epochs" in v[0] else {}))
                      for k, v in runs.items()}
    # the figure's model: the seed with the median test accuracy
    order = sorted(seeds, key=lambda s: (models[s][1]["test"], s))
    pick = order[len(order) // 2]
    res["figure_seed"] = pick
    export(d, models[pick][0], S, pick, out.parent / "gcn_cora_figure.json")
    out.write_text(json.dumps(res, indent=1))
    print(json.dumps(res["summary"], indent=1))


def ego(adj, v, hops=2):
    seen = {v: 0}
    frontier = [v]
    for h in range(1, hops + 1):
        nxt = []
        for u in frontier:
            for w in adj.indices[adj.indptr[u]:adj.indptr[u + 1]]:
                if w not in seen:
                    seen[w] = h
                    nxt.append(int(w))
        frontier = nxt
    return seen


def export(d, model, S, seed, path):
    """Small real subgraphs and the trained weights for the figure."""
    x, y, adj = d["x"], d["y"], d["adj"]
    deg = np.asarray(adj.sum(1)).ravel() + 1  # with the self-loop
    P = np.asarray(x @ model.W[0])  # first layer before propagation: X W0, one 16-vector per node
    out = {h: model.forward(x, hops=h)[0] for h in (0, 1, 2)}
    pred = {h: out[h].argmax(1) for h in out}
    test = set(d["test"].tolist())
    split = np.full(len(y), "", dtype=object)
    split[d["train"]] = "train"
    split[d["val"]] = "val"
    split[d["test"]] = "test"
    # Test nodes picked by hand from the seed's predictions, one per behaviour:
    # neighbours correct a wrong feature-only prediction; the correction needs
    # both hops; neighbours of another class pull a right prediction away; a
    # neighbour of high degree gets a small weight.
    picks = [("fixed", 1837), ("late", 2498), ("misled", 2326), ("hub", 2378)]
    checks = {
        "fixed": lambda v: pred[0][v] != y[v] and pred[1][v] == y[v] and pred[2][v] == y[v],
        "late": lambda v: pred[0][v] != y[v] and pred[1][v] != y[v] and pred[2][v] == y[v],
        "misled": lambda v: pred[0][v] == y[v] and pred[2][v] != y[v],
        "hub": lambda v: pred[2][v] == y[v] and deg[adj.indices[adj.indptr[v]:adj.indptr[v + 1]]].max() >= 15,
    }
    for name, v in picks:
        assert v in test and checks[name](v), (name, v, [pred[h][v] for h in (0, 1, 2)], y[v])
    nodes = sorted({u for _, v in picks for u in ego(adj, v)})
    index = {u: i for i, u in enumerate(nodes)}
    sub = adj[nodes][:, nodes].tocoo()
    edges = sorted({(min(a, b), max(a, b)) for a, b in zip(sub.row.tolist(), sub.col.tolist())})
    r = lambda a: [float(f"{t:.6g}") for t in a]
    fig = dict(
        source="gcn_cora.py main; Planetoid Cora; 2-layer GCN, seed %d" % seed,
        hidden=HIDDEN, classes=d["classes"],
        test_accuracy={str(h): acc(out[h], y, d["test"]) for h in (0, 1, 2)},
        W1=[r(row) for row in model.W[1]],
        nodes=[dict(id=int(u), label=int(y[u]), split=split[u], deg=int(deg[u]), p=r(P[u])) for u in nodes],
        edges=[list(e) for e in edges],
        targets=[dict(story=name, node=index[v], logits={str(h): r(out[h][v]) for h in (0, 1, 2)})
                 for name, v in picks],
    )
    path.write_text(json.dumps(fig, separators=(",", ":")))
    print("figure:", [(n, v, len(ego(adj, v))) for n, v in picks], "nodes", len(nodes), "bytes", path.stat().st_size)


def part_depth(d, seeds, depths, out, early_stop=True):
    x, y, adj = d["x"], d["y"], d["adj"]
    S = normalized(adj)
    F, C = x.shape[1], d["classes"]
    lcc, _ = largest_component(adj)
    res = dict(env=env(), runs={})
    for residual in (False, True):
        for L in depths:
            if residual and L < 3:
                continue
            key = f"{'res' if residual else 'plain'}{L}"
            rs = []
            for seed in seeds:
                m = GCN([F] + [HIDDEN] * (L - 1) + [C], seed, S, residual=residual)
                r, logits = train(m, d, early_stop)
                r["logit_cos_lcc"] = round(mean_cosine(logits[lcc]), 4)
                rs.append(r)
            res["runs"][key] = rs
            print(key, summary([r["test"] for r in rs]), "train", summary([r["train"] for r in rs])["mean"],
                  "cos", np.mean([r["logit_cos_lcc"] for r in rs]).round(3), flush=True)
    res["summary"] = {k: dict(test=summary([r["test"] for r in v]), train=summary([r["train"] for r in v]),
                              epochs=[int(min(r["epochs"] for r in v)), int(max(r["epochs"] for r in v))],
                              logit_cos_lcc=round(float(np.mean([r["logit_cos_lcc"] for r in v])), 4))
                      for k, v in res["runs"].items()}
    out.write_text(json.dumps(res, indent=1))


def part_sgc(d, ks, out):
    """Logistic regression on S^k X (Wu et al., ICML 2019), weight decay chosen
    on the validation set from a small grid; zero initialization, so one run."""
    x, y, adj = d["x"], d["y"], d["adj"]
    S = normalized(adj)
    C = d["classes"]
    lcc, _ = largest_component(adj)
    res = dict(env=env(), runs=[])
    feats = x.toarray()
    k_done = 0
    for k in ks:
        for _ in range(k - k_done):
            feats = S @ feats
        k_done = k
        best = None
        for wd in (0.0, 1e-6, 1e-5, 1e-4, 1e-3):
            W = np.zeros((x.shape[1], C))
            m = np.zeros_like(W)
            v = np.zeros_like(W)
            for t in range(1, 101):
                z = feats[d["train"]] @ W
                z -= z.max(1, keepdims=True)
                p = np.exp(z)
                p /= p.sum(1, keepdims=True)
                p[np.arange(len(d["train"])), y[d["train"]]] -= 1
                g = feats[d["train"]].T @ p / len(d["train"]) + wd * W
                m = 0.9 * m + 0.1 * g
                v = 0.999 * v + 0.001 * g * g
                W -= 0.2 * (m / (1 - 0.9 ** t)) / (np.sqrt(v / (1 - 0.999 ** t)) + 1e-8)
            logits = feats @ W
            r = dict(wd=wd, val=acc(logits, y, d["val"]), test=acc(logits, y, d["test"]))
            if best is None or r["val"] > best["val"]:
                best = r
        best.update(k=k, feature_cos_lcc=round(mean_cosine(feats[lcc]), 4))
        res["runs"].append(best)
        print(best, flush=True)
    out.write_text(json.dumps(res, indent=1))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, required=True)
    ap.add_argument("part", choices=["main", "depth", "depth-full", "sgc"])
    ap.add_argument("--seeds", type=int, default=20)
    args = ap.parse_args()
    d = load_cora(args.data)
    if args.part == "main":
        part_main(d, list(range(args.seeds)), HERE / "results_main.json")
    elif args.part == "depth":
        part_depth(d, list(range(min(args.seeds, 10))), [1, 2, 3, 4, 6, 8, 16, 32], HERE / "results_depth.json")
    elif args.part == "depth-full":  # all 200 epochs, no early stopping
        part_depth(d, list(range(min(args.seeds, 5))), [2, 4, 8, 16], HERE / "results_depth_full.json", early_stop=False)
    else:
        part_sgc(d, [0, 1, 2, 3, 4, 6, 8, 16, 32, 64, 128, 256], HERE / "results_sgc.json")


if __name__ == "__main__":
    main()
