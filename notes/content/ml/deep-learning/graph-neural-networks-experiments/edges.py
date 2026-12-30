"""When do Cora's links help? Eleven small measurements for the graph neural
networks note, all with the data, model and training of gcn_cora.py.

  topics   the names of the seven topics, by matching words with the LINQS files
  reach    how many papers lie within k links, and how many share the topic
  votes    label propagation: the 140 labels and the links, no words
  papers   the note's two papers, and what the links do to all 1,000 test papers
  curve    accuracy as links are replaced, by random ones or by ones to a set topic
  mixtures how much the neighbours of two topics differ as links go to the next topic
  apart    a layer with separate weights for a paper's own words
  ledger   the weights and papers that the note's figures compute with
  depth    accuracy against the number of layers, trained until it stops improving
  eight    what stops eight layers: the links, the dropout, or the lack of a residual connection
  rounds   "sums only" after very many rounds, with a classifier that is trained for longer

Run from notes/ (see gcn_cora.py for the data):

    OPENBLAS_NUM_THREADS=1 python3 content/ml/deep-learning/graph-neural-networks-experiments/edges.py \
        --data work/notebook-data/planetoid all

`topics` also needs cora.content from
https://raw.githubusercontent.com/tkipf/pygcn/master/data/cora/cora.content in the same folder.
Each part writes results_edges_<part>.json here.
"""

from __future__ import annotations

import argparse
import collections
import json
from pathlib import Path

import numpy as np
import scipy.sparse as sp

import gcn_cora as g

HERE = Path(__file__).resolve().parent
PAPERS = (1837, 1834)  # one that the links correct in every run, and one that they spoil in 19 of 20
TOPICS = ["Theory", "Reinforcement learning", "Genetic algorithms", "Neural networks",
          "Probabilistic methods", "Case-based reasoning", "Rule learning"]
LINQS = ["Theory", "Reinforcement_Learning", "Genetic_Algorithms", "Neural_Networks",
         "Probabilistic_Methods", "Case_Based", "Rule_Learning"]


def topics(d, args):
    """Planetoid numbers the topics; the LINQS release names them. Match papers by their sets of words."""
    named = collections.defaultdict(set)
    for line in (args.data / "cora.content").read_text().splitlines():
        cells = line.split()
        words = frozenset(np.flatnonzero(np.array(cells[1:-1]) == "1").tolist())
        named[words].add(cells[-1])
    agree = clash = unclear = 0
    for i in range(d["x"].shape[0]):
        names = named[frozenset(d["x"][i].indices.tolist())]
        want = LINQS[d["y"][i]]
        agree += names == {want}
        clash += want not in names
        unclear += len(names) > 1 and want in names
    sizes = np.bincount(d["y"])
    return dict(topics=TOPICS, sizes=sizes.tolist(), agree=agree, clash=clash, same_words_two_topics=unclear,
                chance=float(((sizes / sizes.sum()) ** 2).sum()))


def reach(d, args):
    """Papers within k links of each test paper (itself left out), and the share of them on its topic."""
    y, adj = d["y"], d["adj"]
    n = len(y)
    out = []
    S = g.normalized(adj)
    power = np.eye(n)[:, d["test"]]
    for _ in range(8):
        power = S @ power  # column i: what each paper weighs for test paper i after eight sums
    step = (adj + sp.eye(n)).tocsr()
    seen = np.eye(n, dtype=np.float32)[:, d["test"]]
    for k in range(1, 9):
        seen = (step @ seen > 0).astype(np.float32)
        count = seen.sum(0) - 1
        same = np.array([seen[y == y[v], i].sum() - 1 for i, v in enumerate(d["test"])])
        trained = seen[d["train"]].sum(0)
        out.append(dict(k=k, median=float(np.median(count)), mean=float(count.mean()),
                        same_topic=float(np.mean(same / count)), pooled=float(same.sum() / count.sum()),
                        sees_a_label=float((trained > 0).mean()),
                        weight_of_eight_sums=float(np.median((power * seen).sum(0) / power.sum(0)))))
        print(out[-1], flush=True)
    return out


def votes(d, args):
    """Label propagation, on Cora's links and on shuffled ones."""
    shuffled = [spread(d, replace_links(d, 1, "random", 1000 + s)) for s in range(args.seeds)]
    return dict(**spread(d, d["adj"]), shuffled=g.summary([r["test"] for r in shuffled]))


def spread(d, adj):
    """Average over neighbours, labelled papers held fixed, until nothing moves."""
    y = d["y"]
    deg = np.maximum(np.asarray(adj.sum(1)).ravel(), 1)
    P = sp.diags(1 / deg) @ adj
    F = np.zeros((len(y), d["classes"]))
    known = np.eye(d["classes"])[y[d["train"]]]
    F[d["train"]] = known
    for i in range(10000):
        G = P @ F
        G[d["train"]] = known
        moved = np.abs(G - F).max()
        F = G
        if moved < 1e-9:
            break
    silent = (F[d["test"]].sum(1) < 1e-12).sum()  # no labelled paper in the component
    return dict(test=g.acc(F, y, d["test"]), steps=i + 1, test_papers_without_a_vote=int(silent))


def papers(d, args):
    x, y, adj = d["x"], d["y"], d["adj"]
    S = g.normalized(adj)
    F, C = x.shape[1], d["classes"]
    te = d["test"]
    nb = lambda v: adj.indices[adj.indptr[v]:adj.indptr[v + 1]]
    same = np.array([(y[nb(v)] == y[v]).mean() for v in te])
    right = collections.defaultdict(list)
    for seed in range(20):
        m = g.GCN([F, g.HIDDEN, C], seed, S)
        g.train(m, d)
        for h in (0, 1, 2):
            right[f"gcn{h}"].append(m.forward(x, hops=h)[0].argmax(1))
        m = g.GCN([F, g.HIDDEN, C], seed, None)
        g.train(m, d)
        right["words"].append(m.forward(x)[0].argmax(1))
    pred = {k: np.array(v) for k, v in right.items()}
    out = dict(seeds=20, papers={}, test={})
    for v in PAPERS:
        out["papers"][str(v)] = dict(topic=TOPICS[y[v]], predicted={
            k: {TOPICS[c]: int(n) for c, n in collections.Counter(p[:, v].tolist()).most_common()} for k, p in pred.items()})
    for name, before in (("same_weights_links_off", "gcn0"), ("trained_on_words", "words")):
        a = pred[before][:, te] == y[te]
        b = pred["gcn2"][:, te] == y[te]
        rows = dict(saved=~a & b, ruined=a & ~b, right_both=a & b, wrong_both=~a & ~b)
        out["test"][name] = {k: dict(mean=float(r.sum(1).mean()), seed15=int(r[15].sum()),
                                     same_topic_neighbours=float(np.mean([same[q].mean() for q in r if q.any()])))
                             for k, r in rows.items()}
    by = {}
    b = pred["gcn2"][:, te] == y[te]
    a = pred["words"][:, te] == y[te]
    for lo, hi in ((0, 0), (1e-9, 0.5), (0.5 + 1e-9, 0.999), (1, 1)):
        q = (same >= lo) & (same <= hi)
        by[f"{lo:.1f}-{hi:.1f}"] = dict(papers=int(q.sum()), words=float(a[:, q].mean()), gcn=float(b[:, q].mean()))
    out["by_share_of_same_topic_neighbours"] = by
    return out


def replace_links(d, share, how, seed):
    """Replace a share of the links. Each one keeps one end; the other end moves to a paper drawn in
    proportion to its links, from anywhere ("random") or from the next topic in a ring ("ring")."""
    rng = np.random.default_rng(seed)
    y, adj = d["y"], d["adj"]
    u, v = sp.triu(adj, 1).nonzero()
    flip = rng.random(len(u)) < 0.5
    u, v = np.where(flip, v, u), np.where(flip, u, v)
    deg = np.asarray(adj.sum(1)).ravel()
    pools = [np.repeat(np.arange(len(y)), np.where(y == c, deg, 0).astype(int)) for c in range(d["classes"])]
    everyone = np.repeat(np.arange(len(y)), deg.astype(int))
    for e in np.flatnonzero(rng.random(len(u)) < share):
        pool = everyone if how == "random" else pools[(y[u[e]] + 1) % d["classes"]]
        v[e] = rng.choice(pool)
    keep = u != v
    m = sp.coo_matrix((np.ones(keep.sum()), (u[keep], v[keep])), shape=adj.shape).tocsr()
    return ((m + m.T) > 0).astype(np.float64)


def fit(d, model, rule):
    """rule "paper": stop as in gcn_cora.py. rule "long": up to 1,000 epochs, until the validation loss
    has not improved for 100, and keep the weights at its lowest."""
    if rule == "paper":
        return g.train(model, d)[0]
    x, y = d["x"], d["y"]
    best = (np.inf, None, 0)
    for epoch in range(1, 1001):
        _, grads = model.loss_grad(x, y, d["train"])
        model.step(grads)
        loss = g.ce(model.forward(x)[0], y, d["val"])
        if loss < best[0]:
            best = (loss, [w.copy() for w in model.W], epoch)
        elif epoch - best[2] >= 100:
            break
    model.W = best[1]
    z = model.forward(x)[0]
    return dict(epochs=best[2], train=g.acc(z, y, d["train"]), val=g.acc(z, y, d["val"]), test=g.acc(z, y, d["test"]))


def curve(d, args):
    F, C = d["x"].shape[1], d["classes"]
    out = dict(seeds=args.seeds, points=[])
    for rule in ("paper", "long"):
        runs = [fit(d, g.GCN([F, g.HIDDEN, C], s, None), rule) for s in range(args.seeds)]
        out[f"words_{rule}"] = g.summary([r["test"] for r in runs])
        for how in ("random", "ring"):
            for share in args.shares:
                if share == 0 and how == "ring":
                    continue
                runs, same = [], []
                for s in range(args.seeds):
                    adj = replace_links(d, share, how, 1000 + s)
                    same.append(g.edge_homophily(adj, d["y"]))
                    runs.append(fit(d, g.GCN([F, g.HIDDEN, C], s, g.normalized(adj)), rule))
                out["points"].append(dict(rule=rule, how=how, share=share, same_topic=round(float(np.mean(same)), 4),
                                          test=g.summary([r["test"] for r in runs]),
                                          train=round(float(np.mean([r["train"] for r in runs])), 3),
                                          epochs=[min(r["epochs"] for r in runs), max(r["epochs"] for r in runs)]))
                print(out["points"][-1], flush=True)
    return out


def mixtures(d, args):
    """For each topic, the shares of the seven topics among its neighbours; then the distance between
    two topics' shares, averaged over the 21 pairs. Also: how many links join two labelled papers, and
    how often random links, drawn as in replace_links, join two papers of one topic."""
    Y = np.eye(d["classes"])[d["y"]]
    out = []
    for share in args.shares:
        links = Y.T @ replace_links(d, share, "ring", 1000) @ Y
        p = links / links.sum(1, keepdims=True)
        gaps = [np.linalg.norm(p[a] - p[b]) for a in range(len(p)) for b in range(a)]
        out.append(dict(share=share, distance=round(float(np.mean(gaps)), 3)))
    known = d["adj"][d["train"]][:, d["train"]]
    by_links = Y.T @ np.asarray(d["adj"].sum(1)).ravel() / d["adj"].sum()
    return dict(ring=out, links_between_labelled_papers=int(known.nnz // 2), chance=round(float((by_links ** 2).sum()), 4))


class Apart(g.GCN):
    """Each layer has a second weight matrix for a node's own row: P H W + H U, built as one GCN
    layer over [P H, H] by keeping both sets of weights in W (stacked by rows)."""

    def __init__(self, dims, seed, prop):
        super().__init__(dims, seed, None)
        self.adj = prop
        rng = np.random.default_rng(seed)
        self.W = [np.vstack([g.glorot(rng, a, b), g.glorot(rng, a, b)]) for a, b in zip(dims[:-1], dims[1:])]
        self.m = [np.zeros_like(w) for w in self.W]
        self.v = [np.zeros_like(w) for w in self.W]

    def forward(self, x, train=False, hops=None):
        def drop(h):
            if not train:
                return h
            if sp.issparse(h):
                h = h.copy()
                h.data *= (self.rng.random(h.data.shape) >= g.DROPOUT) / (1 - g.DROPOUT)
                return h
            return h * ((self.rng.random(h.shape) >= g.DROPOUT) / (1 - g.DROPOUT))
        self.mask = None
        a = drop(x)
        first = sp.hstack([self.adj @ a, a]).tocsr()
        z = first @ self.W[0]
        h = np.maximum(z, 0)
        if train:
            self.mask = (self.rng.random(h.shape) >= g.DROPOUT) / (1 - g.DROPOUT)
            h = h * self.mask
        second = np.hstack([self.adj @ h, h])
        self.cache = first, z, second
        return second @ self.W[1], None

    def loss_grad(self, x, y, idx):
        logits, _ = self.forward(x, train=True)
        first, z, second = self.cache
        q = logits[idx] - logits[idx].max(1, keepdims=True)
        p = np.exp(q)
        p /= p.sum(1, keepdims=True)
        loss = -np.log(p[np.arange(len(idx)), y[idx]]).mean() + g.WEIGHT_DECAY * (self.W[0] ** 2).sum() / 2
        p[np.arange(len(idx)), y[idx]] -= 1
        dz = np.zeros_like(logits)
        dz[idx] = p / len(idx)
        k = self.W[1].shape[0] // 2
        back = dz @ self.W[1].T
        dh = (self.adj.T @ back[:, :k] + back[:, k:]) * self.mask * (z > 0)
        return loss, [np.asarray(first.T @ dh) + g.WEIGHT_DECAY * self.W[0], second.T @ dz]


def apart(d, args):
    F, C = d["x"].shape[1], d["classes"]
    out = {}
    for name, share, how in (("cora", 0, "random"), ("random", 1, "random"), ("ring", 1, "ring")):
        for rule in ("paper", "long"):
            runs = []
            for s in range(args.seeds):
                S = g.normalized(replace_links(d, share, how, 1000 + s))
                runs.append(fit(d, Apart([F, g.HIDDEN, C], s, S), rule))
            out[f"{name}_{rule}"] = dict(test=g.summary([r["test"] for r in runs]),
                                         epochs=[min(r["epochs"] for r in runs), max(r["epochs"] for r in runs)])
            print(name, rule, out[f"{name}_{rule}"], flush=True)
    return out


def depth(d, args):
    """Layers against accuracy with the "long" rule, plain and with residual connections."""
    F, C = d["x"].shape[1], d["classes"]
    S = g.normalized(d["adj"])
    out = {}
    for residual in (False, True):
        for layers in (1, 2, 3, 4, 8):
            if residual and layers < 3:
                continue
            dims = [F] + [g.HIDDEN] * (layers - 1) + [C]
            runs = [fit(d, g.GCN(dims, s, S, residual=residual), "long") for s in range(args.seeds)]
            name = f"{'residual' if residual else 'plain'}{layers}"
            out[name] = dict(test=g.summary([r["test"] for r in runs]), train=g.summary([r["train"] for r in runs]),
                             epochs=[min(r["epochs"] for r in runs), max(r["epochs"] for r in runs)])
            print(name, out[name], flush=True)
    return out


def eight(d, args):
    """Eight layers, always for 1,000 epochs without a stop, changing one thing at a time."""
    F, C = d["x"].shape[1], d["classes"]
    S = g.normalized(d["adj"])
    dims = [F] + [g.HIDDEN] * 7 + [C]
    out = {}
    for name, prop, residual, dropout in (("plain", S, False, 0.5), ("no_links", None, False, 0.5),
                                          ("no_dropout", S, False, 0.0), ("residual", S, True, 0.5)):
        g.DROPOUT = dropout
        runs = []
        for s in range(args.seeds):
            m = g.GCN(dims, s, prop, residual=residual)
            for _ in range(1000):
                m.step(m.loss_grad(d["x"], d["y"], d["train"])[1])
            z = m.forward(d["x"])[0]
            runs.append(dict(train=g.acc(z, d["y"], d["train"]), test=g.acc(z, d["y"], d["test"])))
        g.DROPOUT = 0.5
        out[name] = {k: g.summary([r[k] for r in runs]) for k in ("train", "test")}
        print(name, out[name], flush=True)
    return out


def rounds(d, args):
    """gcn_cora.py's sgc trains its classifier for 100 steps. After hundreds of rounds the papers differ
    so little that this is too few: train for 5,000, keep the step with the best validation accuracy."""
    y, tr = d["y"], d["train"]
    S = g.normalized(d["adj"])
    h = d["x"].toarray()
    out, done = [], 0
    for k in (2, 8, 64, 128, 256):
        for _ in range(k - done):
            h = S @ h
        done = k
        w = np.zeros((h.shape[1], d["classes"]))
        m, v = np.zeros_like(w), np.zeros_like(w)
        seen = {}
        best = dict(val=-1)
        for t in range(1, 5001):
            z = h[tr] @ w
            p = np.exp(z - z.max(1, keepdims=True))
            p /= p.sum(1, keepdims=True)
            p[np.arange(len(tr)), y[tr]] -= 1
            grad = h[tr].T @ p / len(tr)
            m = 0.9 * m + 0.1 * grad
            v = 0.999 * v + 0.001 * grad * grad
            w -= 0.2 * (m / (1 - 0.9 ** t)) / (np.sqrt(v / (1 - 0.999 ** t)) + 1e-8)
            if t % 100 == 0:
                q = h @ w
                r = dict(steps=t, train=g.acc(q, y, tr), val=g.acc(q, y, d["val"]), test=g.acc(q, y, d["test"]))
                if t in (100, 1000, 5000):
                    seen[t] = r
                if r["val"] > best["val"]:
                    best = r
        out.append(dict(rounds=k, best=best, at={str(t): r for t, r in seen.items()}))
        print(out[-1], flush=True)
    return out


def ledger(d, args):
    """What the note's ledgers need: the weights of seed 15 (the median run of gcn_cora.py main), the two
    papers and everything within two links of them, and the scores computed here, for the test."""
    x, y, adj = d["x"], d["y"], d["adj"]
    m = g.GCN([x.shape[1], g.HIDDEN, d["classes"]], 15, g.normalized(adj))
    g.train(m, d)
    first = np.asarray(x @ m.W[0])
    z = {h: m.forward(x, hops=h)[0] for h in (0, 2)}
    deg = np.asarray(adj.sum(1)).ravel() + 1
    near = sorted({u for v in PAPERS for u in g.ego(adj, v)})
    index = {u: i for i, u in enumerate(near)}
    sub = sp.triu(adj[near][:, near], 1).tocoo()
    split = {**{int(v): "train" for v in d["train"]}, **{int(v): "val" for v in d["val"]}, **{int(v): "test" for v in d["test"]}}
    short = lambda a: [float(f"{t:.6g}") for t in a]
    return dict(
        W1=[short(r) for r in m.W[1]],
        nodes=[dict(id=int(u), label=int(y[u]), split=split.get(int(u), ""), deg=int(deg[u]), p=short(first[u])) for u in near],
        edges=sorted([int(a), int(b)] for a, b in zip(sub.row, sub.col)),
        targets=[dict(node=index[v], logits={str(h): short(z[h][v]) for h in z}) for v in PAPERS],
    )


PARTS = dict(topics=topics, reach=reach, votes=votes, papers=papers, curve=curve, mixtures=mixtures,
             apart=apart, depth=depth, eight=eight, rounds=rounds, ledger=ledger)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, required=True)
    ap.add_argument("part", choices=[*PARTS, "all"])
    ap.add_argument("--seeds", type=int, default=10)
    ap.add_argument("--shares", type=float, nargs="*", default=[0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1])
    args = ap.parse_args()
    d = g.load_cora(args.data)
    for name in PARTS if args.part == "all" else [args.part]:
        print("==", name, flush=True)
        res = PARTS[name](d, args)
        (HERE / f"results_edges_{name}.json").write_text(json.dumps(res, indent=None if name == "ledger" else 1) + "\n")
        if name != "curve":
            print(json.dumps(res, indent=1))


if __name__ == "__main__":
    main()
