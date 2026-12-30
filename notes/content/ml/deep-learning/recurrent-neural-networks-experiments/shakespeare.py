"""The Shakespeare models of rnn_lab.py, each trained at several learning rates.

  python3 shakespeare.py train tanh 0.005 0 input.txt runs8/     # network, rate, seed: one .npz and one .json
  python3 shakespeare.py collect input.txt runs8/ > results/shakespeare.json

Networks: tanh, tanh-near-1 (restart.py's start, an orthogonal U times 1.2), gru, lstm (bias 1).
Everything but the rate is rnn_lab.py's: 3,000 updates of Adam with a cosine schedule, 32 streams of 64
letters, gradients clipped to a length of 5.
"""

import json
import os
import sys
from glob import glob
from types import SimpleNamespace

import numpy as np

import restart
import rnn_lab

ARCH = {"tanh": "vanilla", "tanh-near-1": "vanilla", "gru": "gru", "lstm": "lstm"}


def train(name, rate, seed, data, folder):
    if name == "tanh-near-1":
        rnn_lab.Net = restart.start(1.2)
    path = os.path.join(folder, f"{name}_{rate}_{seed}")
    rnn_lab.train(SimpleNamespace(
        arch=ARCH[name], seed=int(seed), hidden=0, data=data, out=path + ".json", batch=32, seq=64, lr=float(rate),
        clip=5.0, steps=3000, cosine=1, log_every=100, eval_every=500, save=path + ".npz"))


def passages(net, val, B=32, T=128):
    """rnn_lab.evaluate(), but the mean loss of each of the 32 passages."""
    L = (len(val) - 1) // B
    xs, ys = val[: B * L].reshape(B, L), val[1 : B * L + 1].reshape(B, L)
    state, loss = net.zero_state(B), []
    for s in range(0, L, T):
        logits, _, _, state = net.forward(xs[:, s : s + T], state)
        logp = rnn_lab.xent(logits.astype(np.float64), ys[:, s : s + T])[2]
        loss.append(-np.take_along_axis(logp, ys[:, s : s + T][..., None], -1)[..., 0])
    return np.concatenate(loss, 1).mean(1)


def reading(net, val, newline, at, k):
    """Per letter, the loss when only the k letters before it are read, and the part of it
    that is the question "does the line end here?"."""
    loss, ends = [], []
    for some in np.split(at, 20):
        x, y = val[some[:, None] + np.arange(-k + 1, 1)], val[some + 1]
        logp = rnn_lab.xent(net.forward(x, net.zero_state(len(some)))[0][:, -1].astype(np.float64), y)[2]
        loss.append(-logp[np.arange(len(y)), y])
        end = np.exp(logp[:, newline])
        ends.append(-np.log(np.where(y == newline, end, 1 - end)))
    return np.concatenate(loss), np.concatenate(ends)


def older(net, val, newline):
    """What letters more than 20 back are worth, at 20,000 held-out places (those of context 100
    stand for all). "near" are the places with a line break among the last 20 letters."""
    at = np.random.default_rng(0).integers(200, len(val) - 1, 20000)
    near = (val[at[:, None] + np.arange(-19, 1)] == newline).any(1)
    everything, last20 = reading(net, val, newline, at, 100), reading(net, val, newline, at, 20)
    r = lambda v: round(float(v.mean()), 3)
    return {"all": r(everything[0]), "last 20": r(last20[0]),
            "near": [r(everything[0][near]), r(last20[0][near])], "far": [r(everything[0][~near]), r(last20[0][~near])],
            "does the line end": [r(everything[1]), r(last20[1])], "share near": r(near)}


def breaks(net, val, newline):
    """The factor of the step that reads a line break against that of the 25 steps after it: the
    median over 300 places whose last line break is 25 to 35 letters back. The gradient is the chart's."""
    places = [a for a in range(200, len(val) - 1) if (val[a - 24 : a + 1] != newline).all() and (val[a - 35 : a - 24] == newline).any()]
    at_break, after = [], []
    for a in np.random.default_rng(1).choice(places, 300, replace=False):
        x = val[a - 99 : a + 1][None]
        best = np.zeros_like(x)
        best[0, -1] = net.forward(x, net.zero_state(1))[0][0, -1].argmax()
        norm = rnn_lab.loss_and_grad(net, x, best, net.zero_state(1), record=True, last_only=True)[3][0]
        b = np.flatnonzero(x[0] == newline)[-1]
        at_break.append(norm[b - 1] / norm[b])
        after.append((norm[b] / norm[b + 25]) ** (1 / 25) if b + 25 < 100 else np.nan)
    return {"at the break": round(float(np.median(at_break)), 3), "after it": round(float(np.nanmedian(after)), 3)}


def best(rows, key="loss"):
    """The rate with the lowest mean loss, for each network, over rates with at least two seeds."""
    out = {}
    for name in ARCH:
        means = {}
        for rate in {r["rate"] for r in rows if r["network"] == name}:
            v = [r[key] for r in rows if r["network"] == name and r["rate"] == rate and key in r]
            if len(v) >= 2:
                means[rate] = float(np.mean(v))
        out[name] = min(means, key=means.get)
    return out


def collect(data, folder):
    _, val, chars = rnn_lab.load(data)
    newline, rows, nets = chars.index("\n"), [], []
    for path in sorted(glob(os.path.join(folder, "*.json"))):
        name, rate, seed = os.path.basename(path)[:-5].split("_")
        run = json.load(open(path))
        row = {"network": name, "rate": float(rate), "seed": int(seed), "loss": round(run["val_final"], 3),
               "training loss": round(run["log"][-1]["train"], 3), "clipped": round(run["clipped_frac"], 4),
               "left after 50": [float(f"{run[k][50]:.2e}") for k in ("reach_init", "reach_final")]}
        rows.append(row)
        nets.append(None)  # the runs at 0.002 are those in runs/, whose weights were not kept
        if os.path.exists(path[:-5] + ".npz"):
            saved = np.load(path[:-5] + ".npz")
            net = nets[-1] = rnn_lab.Net(ARCH[name], len(chars), run["hidden"], np.random.default_rng(0))
            net.p = {k: saved[k] for k in net.p}
            each = passages(net, val)
            row |= {"first half": round(float(each[:16].mean()), 3), "second half": round(float(each[16:].mean()), 3),
                    "worst passage": round(float(each.max()), 2)}
    chosen = best(rows)
    for row, net in zip(rows, nets):
        if net and row["rate"] == chosen[row["network"]]:
            row |= {"older": older(net, val, newline), "breaks": breaks(net, val, newline)}
    print(json.dumps({"best": chosen, "best by the first half": best(rows, "first half"),
                      "best by the second half": best(rows, "second half")})[:-1] + ', "runs": [\n ' + ",\n ".join(map(json.dumps, rows)) + "\n]}")


if __name__ == "__main__":
    {"train": train, "collect": collect}[sys.argv[1]](*sys.argv[2:])
