"""A small SASRec, and the same network with its attention replaced by a learned fade.

    python3 attention.py attention|age|bag SEED MINUTES     (repeat to train on)

Two layers, two heads, 64 numbers per book, the last 50 liked books, dropout 0.2.
The loss is cross-entropy over the catalogue, estimated with 512 negatives per
batch drawn half uniformly and half by popularity, corrected for how often each
is drawn. The weights kept are those with the best hit rate on the 10,000
readers of the tuning set.

attention  each position weighs earlier ones by content and position (SASRec)
age        the weight of an earlier position depends only on how long ago it was,
           one learned number per age and head; values, residuals and MLP stay
bag        one uniform average of everything so far, then the MLP: no order
"""
import json
import sys
import time
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

from data import BOOKS, Data, ranks

HERE = Path(__file__).parent
L, D, HEADS, NEG = 50, 64, 2, 512
PAD = BOOKS
torch.set_num_threads(2)


class Mix(nn.Module):
    def __init__(self, kind):
        super().__init__()
        self.kind = kind
        self.v, self.o = nn.Linear(D, D), nn.Linear(D, D)
        if kind == "attention":
            self.q, self.k = nn.Linear(D, D), nn.Linear(D, D)
        if kind == "age":
            self.b = nn.Parameter(torch.zeros(HEADS, L))
        age = torch.arange(L)[:, None] - torch.arange(L)[None]
        self.register_buffer("age", age.clamp(min=0), persistent=False)
        self.register_buffer("past", age >= 0, persistent=False)

    def forward(self, x, real):
        B, T, _ = x.shape
        cut = lambda y: y.view(B, T, HEADS, D // HEADS).transpose(1, 2)
        ok = (self.past & real[:, None, :])[:, None]
        ok = ok | torch.eye(T, dtype=torch.bool)
        if self.kind == "attention":
            y = F.scaled_dot_product_attention(cut(self.q(x)), cut(self.k(x)), cut(self.v(x)), attn_mask=ok, dropout_p=0.2 if self.training else 0)
        else:
            a = self.b[:, self.age][None] if self.kind == "age" else torch.zeros(1, 1, T, T)
            a = a.masked_fill(~ok, -1e9).softmax(-1)
            y = F.dropout(a.expand(B, HEADS, T, T), 0.2, self.training) @ cut(self.v(x))
        return self.o(y.transpose(1, 2).reshape(B, T, D))


class Net(nn.Module):
    def __init__(self, kind):
        super().__init__()
        self.kind = kind
        self.item = nn.Embedding(BOOKS + 1, D, padding_idx=PAD)
        nn.init.normal_(self.item.weight, std=0.05)
        self.pos = nn.Parameter(torch.randn(L, D) * 0.05)
        self.bias = nn.Parameter(torch.zeros(BOOKS))
        n = 1 if kind == "bag" else 2
        self.mix = nn.ModuleList(Mix(kind) for _ in range(n))
        self.n1 = nn.ModuleList(nn.LayerNorm(D) for _ in range(n))
        self.n2 = nn.ModuleList(nn.LayerNorm(D) for _ in range(n))
        self.ff = nn.ModuleList(nn.Sequential(nn.Linear(D, 4 * D), nn.GELU(), nn.Dropout(0.2), nn.Linear(4 * D, D)) for _ in range(n))
        self.end = nn.LayerNorm(D)

    def forward(self, seq):
        real = seq != PAD
        x = self.item(seq) * 8
        if self.kind == "attention":
            x = x + self.pos * 8
        x = F.dropout(x, 0.2, self.training)
        for m, a, b, f in zip(self.mix, self.n1, self.n2, self.ff):
            y = F.dropout(m(a(x), real), 0.2, self.training)
            x = y if self.kind == "bag" else x + y
            x = x + F.dropout(f(b(x)), 0.2, self.training)
        return self.end(x)


def pad(h):
    out = np.full(L, PAD)
    h = h[-L:]
    if len(h):
        out[-len(h):] = h
    return out


def evaluate(net, d, users, keep=None, shuffle=None):
    """Ranks of the held-out books. Shuffling applies to the whole history, then it is cut."""
    net.eval()
    rng = np.random.default_rng(shuffle or 0)
    out = []
    with torch.no_grad():
        w = net.item.weight[:BOOKS]
        for c in range(0, len(users), 500):
            us = users[c : c + 500]
            hs = [d.history(x) for x in us]
            if shuffle is not None:
                hs = [rng.permutation(h) for h in hs]
            if keep:
                hs = [h[-keep:] for h in hs]
            h = net(torch.tensor(np.stack([pad(h) for h in hs])))[:, -1]
            out.append(ranks((h @ w.T + net.bias).numpy(), d, us))
    net.train()
    return np.concatenate(out)


def main(kind, seed, minutes):
    state = Path(f"/tmp/seqrec-{kind}-{seed}.pt")
    d = Data()
    test, tune = d.split()
    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)
    net = Net(kind)
    opt = torch.optim.AdamW(net.parameters(), lr=2e-3, weight_decay=0.01)
    log, best = [], (-1, None)
    if state.exists():
        s = torch.load(state, weights_only=False)
        net.load_state_dict(s["net"]); opt.load_state_dict(s["opt"]); log, best = s["log"], s["best"]
        rng = np.random.default_rng([seed, len(log)]); torch.manual_seed(seed + 1000 * len(log))
    pop = np.asarray(d.likes.sum(0)).ravel().astype(float)
    q = 0.5 / BOOKS + 0.5 * pop / pop.sum()
    cum = np.cumsum(q); cum /= cum[-1]
    logq = torch.tensor(np.log(q * NEG), dtype=torch.float32)
    n = np.diff(d.start) - 1
    readers = np.nonzero(n >= 2)[0]
    t0 = time.time()
    while time.time() - t0 < minutes * 60:
        rng.shuffle(readers)
        total = 0.0
        for c in range(0, len(readers) - 255, 256):
            us = readers[c : c + 256]
            seq = np.full((256, L + 1), PAD)
            # a window of 51 books ending anywhere in the history
            end = n[us] - np.floor(rng.random(256) * np.maximum(n[us] - L, 1)).astype(int)
            for k, (x, e) in enumerate(zip(us, end)):
                h = d.i[d.start[x] + max(0, e - L - 1) : d.start[x] + e]
                seq[k, -len(h):] = h
            seq = torch.tensor(seq)
            inp, tgt = seq[:, :-1], seq[:, 1:]
            m = inp != PAD
            h, y = net(inp)[m], tgt[m]
            neg = torch.tensor(np.minimum(np.searchsorted(cum, rng.random(NEG)), BOOKS - 1))
            w = net.item.weight
            good = (h * w[y]).sum(-1) + net.bias[y]
            bad = h @ w[neg].T + net.bias[neg] - logq[neg]
            bad = bad.masked_fill(y[:, None] == neg[None], -1e9)
            loss = (torch.logsumexp(torch.cat([good[:, None], bad], 1), 1) - good).mean()
            opt.zero_grad(); loss.backward()
            nn.utils.clip_grad_norm_(net.parameters(), 1.0)
            opt.step()
            total += loss.item()
        r = float((evaluate(net, d, tune) <= 10).mean())
        log.append([round(total / (len(readers) // 256), 4), round(r, 4)])
        if r > best[0]:
            best = (r, {k: v.clone() for k, v in net.state_dict().items()})
        print(kind, seed, len(log), log[-1], round(time.time() - t0), flush=True)
    torch.save({"net": net.state_dict(), "opt": opt.state_dict(), "log": log, "best": best}, state)
    net.load_state_dict(best[1])
    R = evaluate(net, d, test)
    out = {"kind": kind, "seed": seed, "epochs": len(log), "tune": log, "test_hit10": round(float((R <= 10).mean()), 4), "test_hit50": round(float((R <= 50).mean()), 4),
           "keep_last": {str(k): round(float((evaluate(net, d, test, keep=k) <= 10).mean()), 4) for k in (1, 2, 3, 5, 10, 20)},
           "shuffled": round(float((evaluate(net, d, test, shuffle=1) <= 10).mean()), 4)}
    if kind == "age":
        out["weights"] = [[round(float(v), 4) for v in b.softmax(0)] for m in net.mix for b in m.b.detach()]
    np.savez_compressed(f"/tmp/seqrec-{kind}-{seed}.npz", test=test, ranks=R)
    (HERE / f"results-net-{kind}-{seed}.json").write_text(json.dumps(out) + "\n")
    print(json.dumps(out), flush=True)


if __name__ == "__main__":
    main(sys.argv[1], int(sys.argv[2]), float(sys.argv[3]))
