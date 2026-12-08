"""Activation scale and trainability of a deep ReLU MLP under He and Xavier init.

A stack of L hidden ReLU layers of width w on standardized digits, softmax
output, the same backward pass as the note's MLP applied layer by layer.
Run: python depth_init.py > results/depth_init.txt
"""
import json

import numpy as np
from sklearn.datasets import load_digits
from sklearn.model_selection import train_test_split

L, W, EPOCHS, BATCH, LR = 30, 128, 20, 32, 0.02
SEEDS = range(5)


def init(dims, scheme, rng):
    Ws = []
    for n_in, n_out in zip(dims[:-1], dims[1:]):
        var = 2 / n_in if scheme == "he" else 2 / (n_in + n_out)
        Ws.append(rng.normal(0.0, np.sqrt(var), size=(n_out, n_in)))
    return Ws, [np.zeros(n) for n in dims[1:]]


def forward(Ws, bs, X):
    acts, pre = [X], []
    for k, (Wk, bk) in enumerate(zip(Ws, bs)):
        z = acts[-1] @ Wk.T + bk
        pre.append(z)
        acts.append(z if k == len(Ws) - 1 else np.maximum(z, 0.0))
    return acts, pre


def loss_grads(Ws, bs, X, y):
    acts, pre = forward(Ws, bs, X)
    z = acts[-1]
    z = z - z.max(axis=1, keepdims=True)
    logp = z - np.log(np.exp(z).sum(axis=1, keepdims=True))
    B = len(y)
    loss = -logp[np.arange(B), y].mean()
    G = np.exp(logp)
    G[np.arange(B), y] -= 1
    G /= B
    gW, gb = [None] * len(Ws), [None] * len(Ws)
    for k in range(len(Ws) - 1, -1, -1):
        gW[k] = G.T @ acts[k]
        gb[k] = G.sum(axis=0)
        if k:
            G = (G @ Ws[k]) * (pre[k - 1] > 0)
    return loss, gW, gb, acts


X, y = load_digits(return_X_y=True)
dims = [64] + [W] * L + [10]
out = {}
for scheme in ("he", "xavier"):
    for seed in SEEDS:
        Xtr, Xte, ytr, yte = train_test_split(X.astype(float), y, test_size=0.25,
                                              stratify=y, random_state=seed)
        mu, sd = Xtr.mean(0), Xtr.std(0) + 1e-8
        Xtr, Xte = (Xtr - mu) / sd, (Xte - mu) / sd
        rng = np.random.default_rng(seed)
        Ws, bs = init(dims, scheme, rng)
        loss0, gW, _, acts = loss_grads(Ws, bs, Xtr, ytr)
        rms = [float(np.sqrt((a ** 2).mean())) for a in acts[1:-1]]
        gnorm = [float(np.linalg.norm(g)) for g in gW]
        curve = [float(loss0)]
        order_rng = np.random.default_rng(1000 + seed)
        for _ in range(EPOCHS):
            order = order_rng.permutation(len(Xtr))
            for s in range(0, len(order), BATCH):
                idx = order[s:s + BATCH]
                _, gW_, gb_, _ = loss_grads(Ws, bs, Xtr[idx], ytr[idx])
                for k in range(len(Ws)):
                    Ws[k] -= LR * gW_[k]
                    bs[k] -= LR * gb_[k]
            curve.append(float(loss_grads(Ws, bs, Xtr, ytr)[0]))
        acts, _ = forward(Ws, bs, Xte)
        acc = float((acts[-1].argmax(1) == yte).mean())
        out[f"{scheme}/{seed}"] = dict(rms=rms, grad_norm=gnorm, curve=curve, test_acc=acc)
        print(f"{scheme:6s} seed {seed}: rms h1 {rms[0]:.3g} h{L} {rms[-1]:.3g} | "
              f"|dW1| {gnorm[0]:.3g} |dW{L+1}| {gnorm[-1]:.3g} | loss0 {curve[0]:.4f} "
              f"loss@1 {curve[1]:.4f} loss@5 {curve[5]:.4f} loss@{EPOCHS} {curve[-1]:.4f} | test {acc:.4f}")
print(f"L={L} width={W} epochs={EPOCHS} batch={BATCH} lr={LR} numpy {np.__version__}")
json.dump(out, open("results/depth_init.json", "w"))
