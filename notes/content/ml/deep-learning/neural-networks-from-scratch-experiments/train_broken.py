"""Train the right backward pass and every planted mistake on the digits.

Same data, splits, initialization and batch order as train.py's first row
(64 hidden units, SGD at 0.1, batch 32, 30 epochs, seeds 0 to 9), so the run
without a mistake has to end where that row's runs ended: it is checked.
Run: python train_broken.py > results/train_broken.txt
(writes results/train_broken.json: test images right, of 450, and the loss on
the training images, before training and after each epoch; and the figure's copy)
"""
import json
import sys
import time
from pathlib import Path

import numpy as np
from sklearn.datasets import load_digits
from sklearn.model_selection import train_test_split

from mistakes import MISTAKES, load

HIDDEN, EPOCHS, BATCH, RATE, SEEDS = 64, 30, 32, 0.1, range(10)
X_ALL, Y_ALL = load_digits(return_X_y=True)


def start(seed, d_in=64, d_out=10):
    r = np.random.default_rng(seed)
    return {"W1": r.normal(0, np.sqrt(2 / d_in), (HIDDEN, d_in)), "b1": np.zeros(HIDDEN),
            "W2": r.normal(0, np.sqrt(2 / HIDDEN), (d_out, HIDDEN)), "b2": np.zeros(d_out)}


def split(seed):
    a, b, ya, yb = train_test_split(X_ALL, Y_ALL, test_size=0.25, stratify=Y_ALL, random_state=seed)
    mu, sd = a.mean(axis=0), a.std(axis=0) + 1e-8
    return (a - mu) / sd, ya, (b - mu) / sd, yb


def run(name, seed):
    net = load(name)
    X, y, Xt, yt = split(seed)
    p = start(seed)
    order = np.random.default_rng(1000 + seed)
    right, losses = [], []

    def note():
        right.append(int((net.forward(p, Xt)[2].argmax(axis=1) == yt).sum()))
        losses.append(float(net.loss(p, X, y)))

    note()
    for _ in range(EPOCHS):
        o = order.permutation(len(X))
        for i in range(0, len(o), BATCH):
            j = o[i:i + BATCH]
            net.step(p, net.backward(p, X[j], y[j]), RATE)
        note()
    return {"right": right, "loss": losses}


if __name__ == "__main__":
    old = json.load(open("results/train.json"))["digits/sgd/h64/lr0.1"]["runs"]
    out = {}
    np.seterr(all="ignore")  # "sum" overflows
    for name in (None, *MISTAKES):
        t = time.perf_counter()
        runs = [run(name, s) for s in SEEDS]
        out[name or "none"] = runs
        acc = np.array([r["right"][-1] for r in runs]) / 4.5
        five = np.array([r["right"][5] for r in runs]) / 4.5
        print(f"{name or 'none':8s} test {acc.mean():5.2f}% sd {acc.std(ddof=1):4.2f} ({acc.min():.1f} to {acc.max():.1f}) | "
              f"after 5 epochs {five.mean():5.2f}% | train loss {np.mean([r['loss'][-1] for r in runs]):.4f} | "
              f"{time.perf_counter() - t:.0f}s", flush=True)
        if name is None:
            assert np.allclose(acc / 100, [r["test_acc"] for r in old]), "differs from train.py"
    print("numpy", np.__version__, "python", sys.version.split()[0])
    for runs in out.values():
        for r in runs:  # an overflowed loss is not a number, and JSON has none
            r["loss"] = [round(v, 5) if np.isfinite(v) else None for v in r["loss"]]
    Path("results/train_broken.json").write_text(json.dumps(out, separators=(",", ":")) + "\n")
    figure = Path(__file__).resolve().parents[4] / "src/figures/ml/deep-learning/neural-networks-from-scratch/broken"
    (figure / "runs.json").write_text(json.dumps({k: [r["right"] for r in v] for k, v in out.items()}, separators=(",", ":")) + "\n")
