"""Predict a letter from the three before it: averaged, or side by side.

    python3 letters.py input.txt      # writes letters.json

input.txt is Karpathy's tinyshakespeare, 1,115,394 characters:
https://raw.githubusercontent.com/karpathy/char-rnn/master/data/tinyshakespeare/input.txt
The first 90% trains, the last 10% scores. Losses are nats per letter.
"""
import json
import sys
from collections import Counter, defaultdict
from itertools import permutations
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

torch.set_num_threads(2)
N = 3


def load(path):
    text = Path(path).read_text()
    chars = sorted(set(text))
    ids = np.array([chars.index(c) for c in text]) if len(text) < 10_000 \
        else np.vectorize({c: i for i, c in enumerate(chars)}.get)(np.array(list(text)))
    cut = int(.9 * len(ids))
    return chars, ids[:cut], ids[cut:]


def windows(ids):
    x = np.stack([ids[i:len(ids) - N + i] for i in range(N)], 1)
    return torch.tensor(x), torch.tensor(ids[N:])


class Net(nn.Module):
    def __init__(self, mode, width, vocab, dim=16):
        super().__init__()
        self.mode = mode
        self.emb = nn.Embedding(vocab, dim)
        d = dim * (N if mode == "side by side" else 1)
        self.f = nn.Linear(d, vocab) if not width else nn.Sequential(
            nn.Linear(d, width), nn.ReLU(), nn.Linear(width, vocab))

    def forward(self, x):
        e = self.emb(x)
        return self.f(e.flatten(1) if self.mode == "side by side" else e.mean(1))


def fit(mode, width, dim, seed, tr, va, vocab, steps=6000):
    torch.manual_seed(seed)
    net = Net(mode, width, vocab, dim)
    opt = torch.optim.Adam(net.parameters(), 2e-3)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, steps)
    X, Y = tr
    for _ in range(steps):
        i = torch.randint(len(X), (512,))
        loss = F.cross_entropy(net(X[i]), Y[i])
        opt.zero_grad()
        loss.backward()
        opt.step()
        sched.step()
    with torch.no_grad():
        return (sum(p.numel() for p in net.parameters()),
                F.cross_entropy(net(va[0]), va[1]).item())


def table(tr, va, vocab, key, pseudo):
    """No network: count what followed each context, smoothed with the
    overall letter frequencies times `pseudo`. `key` says which contexts
    count as the same one."""
    base = np.bincount(tr[1].numpy(), minlength=vocab) + 1
    base = base / base.sum()
    seen = defaultdict(lambda: np.zeros(vocab))
    for c, y in zip(tr[0].tolist(), tr[1].tolist()):
        seen[key(c)][y] += 1
    nats = 0
    for c, y in zip(va[0].tolist(), va[1].tolist()):
        k = seen.get(key(c))
        n = 0 if k is None else k.sum()
        p = ((0 if k is None else k[y]) + pseudo * base[y]) / (n + pseudo)
        nats -= np.log(p)
    return nats / len(va[1])


def orders(ids, chars, letters):
    """What follows each order of the same letters, in the training text."""
    text = "".join(chars[i] for i in ids)
    out = {}
    for p in sorted(set(permutations(letters))):
        c = Counter(text[i + N] for i in range(len(text) - N)
                    if text[i:i + N] == "".join(p))
        out["".join(p)] = dict(seen=sum(c.values()), next=c.most_common(5))
    return out


if __name__ == "__main__":
    chars, tr, va = load(sys.argv[1])
    V = len(chars)
    eir = orders(tr, chars, "eir")
    tr, va = windows(tr), windows(va)
    out = {"eir": eir, "tables": {}, "nets": []}
    for name, key in (("averaged", lambda c: tuple(sorted(c))), ("side by side", tuple)):
        out["tables"][name] = {str(a): round(table(tr, va, V, key, a), 3) for a in (1, 3, 10, 30)}
        print(name, out["tables"][name], flush=True)
    for mode, width, dim in (
            ("averaged", 0, 16), ("side by side", 0, 16),
            ("averaged", 128, 16), ("side by side", 128, 16),
            ("averaged", 178, 16), ("averaged", 1024, 32)):
        runs = [fit(mode, width, dim, s, tr, va, V) for s in range(3)]
        out["nets"].append(dict(mode=mode, width=width, dim=dim, numbers=runs[0][0],
                                nats=[round(r[1], 3) for r in runs]))
        print(out["nets"][-1], flush=True)
    Path(__file__).with_name("letters.json").write_text(json.dumps(out, indent=1))
