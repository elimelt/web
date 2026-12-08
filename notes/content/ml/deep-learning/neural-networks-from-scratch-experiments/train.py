"""Train the note's MLP on scikit-learn's bundled digits and iris data.

Each seed draws its own stratified train/test split, initialization and
minibatch order. Run: python train.py > results/train.txt
(writes results/train.json as well)
"""
import json
import sys
import time

import numpy as np
from sklearn.datasets import load_digits, load_iris
from sklearn.model_selection import train_test_split

from mlp import MLP

SEEDS = range(10)


def accuracy(model, X, y):
    logp, _ = model.forward(X)
    return float((logp.argmax(axis=1) == y).mean())


def run(X, y, hidden, epochs, batch, opt, lr, seed):
    Xtr, Xte, ytr, yte = train_test_split(
        X, y, test_size=0.25, stratify=y, random_state=seed)
    mu, sd = Xtr.mean(axis=0), Xtr.std(axis=0) + 1e-8   # train statistics only
    Xtr, Xte = (Xtr - mu) / sd, (Xte - mu) / sd
    K = int(y.max()) + 1
    model = MLP(X.shape[1], hidden, K, seed=seed)
    rng = np.random.default_rng(1000 + seed)
    state = {}
    curve = []
    for _ in range(epochs):
        order = rng.permutation(len(Xtr))
        for s in range(0, len(order), batch):
            idx = order[s:s + batch]
            _, g = model.loss_and_grads(Xtr[idx], ytr[idx])
            if opt == "sgd":
                model.step(g, lr=lr)
            else:
                model.step_momentum(g, state, lr=lr, mu=0.9)
        loss, _ = model.loss_and_grads(Xtr, ytr)
        curve.append(float(loss))
    dead = int(((Xtr @ model.W1.T + model.b1) <= 0).all(axis=0).sum())
    return {"train_acc": accuracy(model, Xtr, ytr), "test_acc": accuracy(model, Xte, yte),
            "final_train_loss": curve[-1], "curve": curve, "dead_hidden_units": dead,
            "n_train": len(Xtr), "n_test": len(Xte)}


configs = [
    ("digits", "sgd", 64, 30, 32, 0.1),
    ("digits", "momentum", 64, 30, 32, 0.01),
    ("digits", "sgd-small-lr", 64, 30, 32, 0.01),
    ("iris", "sgd", 4, 200, 16, 0.05),
]
data = {"digits": load_digits(return_X_y=True), "iris": load_iris(return_X_y=True)}
out = {}
for name, opt, hidden, epochs, batch, lr in configs:
    X, y = data[name]
    X = X.astype(np.float64)
    t0 = time.perf_counter()
    runs = [run(X, y, hidden, epochs, batch, "sgd" if opt.startswith("sgd") else opt, lr, s)
            for s in SEEDS]
    dt = time.perf_counter() - t0
    te = np.array([r["test_acc"] for r in runs])
    tr = np.array([r["train_acc"] for r in runs])
    key = f"{name}/{opt}/h{hidden}/lr{lr}"
    out[key] = {"config": dict(data=name, opt=opt, hidden=hidden, epochs=epochs,
                               batch=batch, lr=lr), "runs": runs, "seconds": dt}
    print(f"{key:28s} test {te.mean():.4f} sd {te.std(ddof=1):.4f} "
          f"min {te.min():.4f} max {te.max():.4f} | train {tr.mean():.4f} | "
          f"loss@5 {np.mean([r['curve'][4] for r in runs]):.4f} "
          f"final {np.mean([r['final_train_loss'] for r in runs]):.4f} | "
          f"dead {[r['dead_hidden_units'] for r in runs]} | {dt:.1f}s")
print("numpy", np.__version__, "python", sys.version.split()[0])
json.dump(out, open("results/train.json", "w"))
