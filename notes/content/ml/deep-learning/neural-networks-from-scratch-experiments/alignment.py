"""Which way the wrong derivatives point, compared with the right ones.

While the network trains with a mistake (as in train_broken.py), this takes the
derivatives of the loss on all training images at the current weights, once
from the backward pass with the mistake and once from the right one, and prints
the cosine of the angle between them for the first layer (W1 and b1 together).
1 is the same direction, 0 unrelated, below 0 against it. Mean of ten seeds.
Run: python alignment.py > results/alignment.txt
"""
import numpy as np

from mistakes import load
from train_broken import BATCH, EPOCHS, RATE, SEEDS, split, start

AFTER = (0, 1, 5, 30)
right = load()


def first_layer(g, p):
    return np.concatenate([np.ravel(g[k] + 0 * p[k]) for k in ("W1", "b1")])


def cosines(name, seed):
    net = load(name)
    X, y, _, _ = split(seed)
    p = start(seed)
    order = np.random.default_rng(1000 + seed)
    out = []
    for epoch in range(EPOCHS + 1):
        if epoch in AFTER:
            a = first_layer(right.backward(p, X, y), p)
            b = first_layer(net.backward(p, X, y), p)
            out.append(a @ b / np.linalg.norm(a) / np.linalg.norm(b))
        o = order.permutation(len(X))
        for i in range(0, len(o), BATCH):
            j = o[i:i + BATCH]
            net.step(p, net.backward(p, X[j], y[j]), RATE)
    return out


print("cosine, first layer, after", *AFTER, "passes")
for name in ("mask", "transpose", "axis", "extra", "random"):
    c = np.array([cosines(name, s) for s in SEEDS])
    print(f"{name:9s}", *(f"{v:5.2f}" for v in c.mean(axis=0)), "| lowest and highest seed at 30:",
          f"{c[:, -1].min():.2f} {c[:, -1].max():.2f}")
print("numpy", np.__version__)
