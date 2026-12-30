"""Graph attention (Velickovic et al., ICLR 2018) on Cora's own links and on shuffled ones, for the
graph neural networks note: can learned weights turn useless neighbours down?

Their Cora network: 8 heads of 8 numbers, then one head per topic; dropout 0.6 on the inputs and on the
attention weights, weight decay 0.0005, Adam at 0.005. Training stops by the "long" rule of edges.py.
Needs PyTorch (CPU, about ten seconds a run). `--check` compares a layer with sums written out by hand.

    python3 attention.py --data work/notebook-data/planetoid      # writes results_attention.json
"""

import argparse
import json
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as fn

import edges as e
import gcn_cora as g

DROP = 0.6


class Layer(torch.nn.Module):
    def __init__(self, size_in, size, heads):
        super().__init__()
        self.shape = heads, size
        new = lambda *dims: torch.nn.Parameter(torch.nn.init.xavier_uniform_(torch.empty(*dims), 1.414))
        self.w = new(size_in, heads * size)
        self.me, self.other = new(1, heads, size), new(1, heads, size)

    def forward(self, x, me, other):
        """Paper me[k] listens to paper other[k]; every paper is on its own list too."""
        n = len(x)
        z = (fn.dropout(x, DROP, self.training) @ self.w).view(n, *self.shape)
        score = fn.leaky_relu((z * self.me).sum(-1)[me] + (z * self.other).sum(-1)[other], 0.2)
        top = torch.full((n, self.shape[0]), -torch.inf).index_reduce(0, me, score.detach(), "amax")
        a = (score - top[me]).exp()
        a = a / torch.zeros(n, self.shape[0]).index_add(0, me, a)[me]
        self.weights = a.detach()
        a = fn.dropout(a, DROP, self.training)
        return torch.zeros(n, *self.shape).index_add(0, me, z[other] * a[..., None]).flatten(1)


def pairs(adj):
    c, own = adj.tocoo(), np.arange(adj.shape[0])
    return torch.tensor(np.r_[c.row, own]).long(), torch.tensor(np.r_[c.col, own]).long()


def run(d, adj, seed):
    torch.manual_seed(seed)
    me, other = pairs(adj)
    x, y = torch.tensor(d["x"].toarray(), dtype=torch.float32), torch.tensor(d["y"])
    tr, va, te = (torch.tensor(d[k]) for k in ("train", "val", "test"))
    first, second = Layer(x.shape[1], 8, 8), Layer(64, d["classes"], 1)
    model = torch.nn.ModuleList([first, second])
    forward = lambda: second(fn.elu(first(x, me, other)), me, other)
    adam = torch.optim.Adam(model.parameters(), lr=0.005, weight_decay=5e-4)
    best = dict(loss=float("inf"), epochs=0)
    for epoch in range(1, 1001):
        model.train()
        adam.zero_grad()
        fn.cross_entropy(forward()[tr], y[tr]).backward()
        adam.step()
        model.eval()
        with torch.no_grad():
            z = forward()
        loss = fn.cross_entropy(z[va], y[va]).item()
        if loss < best["loss"]:
            own = slice(len(me) - len(x), None)
            best = dict(loss=loss, epochs=epoch, test=(z[te].argmax(1) == y[te]).float().mean().item(),
                        own_weight=first.weights[own].mean().item())
        elif epoch - best["epochs"] >= 100:
            break
    return best


def check():
    torch.manual_seed(0)
    n = 6
    up = np.triu(np.random.default_rng(0).random((n, n)) < 0.4, 1)
    me, other = pairs(g.sp.csr_matrix((up | up.T).astype(float)))
    layer, x = Layer(5, 3, 2).eval(), torch.randn(n, 5)
    got = layer(x, me, other).view(n, 2, 3)
    z = (x @ layer.w).view(n, 2, 3)
    for i in range(n):
        near = [i] + [j for j in range(n) if up[i, j] or up[j, i]]
        for h in range(2):
            s = torch.stack([fn.leaky_relu(z[i, h] @ layer.me[0, h] + z[j, h] @ layer.other[0, h], 0.2) for j in near])
            want = sum(a * z[j, h] for a, j in zip(torch.softmax(s, 0), near))
            assert torch.allclose(got[i, h], want, atol=1e-5)
    print("matches the sums written out")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path)
    ap.add_argument("--seeds", type=int, default=10)
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()
    torch.set_num_threads(1)
    check()
    if not args.check:
        d = g.load_cora(args.data)
        out = {}
        for name, share in (("cora", 0), ("shuffled", 1)):
            runs = [run(d, e.replace_links(d, share, "random", 1000 + s), s) for s in range(args.seeds)]
            even = [float((1 / (1 + e.replace_links(d, share, "random", 1000 + s).sum(1))).mean()) for s in range(args.seeds)]
            out[name] = dict(own_weight_if_even=round(float(np.mean(even)), 3), test=g.summary([r["test"] for r in runs]),
                             own_weight=round(float(np.mean([r["own_weight"] for r in runs])), 3),
                             epochs=[min(r["epochs"] for r in runs), max(r["epochs"] for r in runs)])
            print(name, out[name], flush=True)
        (Path(__file__).parent / "results_attention.json").write_text(json.dumps(out, indent=1) + "\n")
