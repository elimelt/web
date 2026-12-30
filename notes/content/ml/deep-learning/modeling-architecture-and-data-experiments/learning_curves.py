"""How many labelled digits is a convolution's assumption worth?

Trains a small convolutional network with pooling, the same without pooling,
and a fully connected one of the same size on n digits, for n from 100 to 50,000, and measures the error on the
10,000 test digits. Then does it all again with the pixels of every image
moved by one fixed shuffle, which removes the thing a convolution assumes
(that nearby pixels belong together) and no information.

Every network, size and condition is run at three learning rates with five
seeds each. summarize.py keeps the rate with the least mean error on 10,000
digits held out of the training set.

    python learning_curves.py --data DIR --out learning_curves.jsonl

DIR holds the four original MNIST files. Results are appended line by line, and a
run already in the file is skipped, so several copies can share one file.
The network with average pooling was run with --kinds conv-average --sizes 1000.
"""
import argparse, gzip, json, os, time
from pathlib import Path

import numpy as np
import torch
from torch import nn

SIZES = [100, 300, 1000, 3000, 10_000, 50_000]
RATES = [1e-3, 3e-3, 1e-2]
SEEDS = [1, 2, 3, 4, 5]
BATCH = 64


def steps_for(n):
    return max(1000, 8 * n // BATCH)


def read_idx(path):
    raw = gzip.open(path).read()
    dims = raw[3]
    shape = [int.from_bytes(raw[4 + 4 * i:8 + 4 * i], "big") for i in range(dims)]
    return np.frombuffer(raw, np.uint8, offset=4 + 4 * dims).reshape(shape)


def load(folder):
    f = lambda name: torch.tensor(read_idx(Path(folder) / name))
    x = (f("train-images-idx3-ubyte.gz").float().flatten(1) / 255 - 0.1307) / 0.3081
    t = (f("t10k-images-idx3-ubyte.gz").float().flatten(1) / 255 - 0.1307) / 0.3081
    y, u = f("train-labels-idx1-ubyte.gz").long(), f("t10k-labels-idx1-ubyte.gz").long()
    return dict(x=x[:50_000], y=y[:50_000], vx=x[50_000:], vy=y[50_000:], tx=t, ty=u)


def network(kind):
    if kind.startswith("conv"):
        # The three differ only in how each layer halves the picture: by keeping the largest (or the mean)
        # of every 2 by 2 square, or by moving the filter two pixels at a time. The weights are the same.
        stride = 2 if kind == "conv-stride" else 1
        half = {"conv": nn.MaxPool2d(2), "conv-average": nn.AvgPool2d(2), "conv-stride": nn.Identity()}[kind]
        return nn.Sequential(
            nn.Unflatten(1, (1, 28, 28)),
            nn.Conv2d(1, 8, 5, stride, padding=2), nn.ReLU(), half,
            nn.Conv2d(8, 16, 5, stride, padding=2), nn.ReLU(), half,
            nn.Flatten(), nn.Linear(16 * 7 * 7, 128), nn.ReLU(), nn.Linear(128, 10))
    hidden = {"full": 132, "full-4x": 528}[kind]
    return nn.Sequential(nn.Linear(784, hidden), nn.ReLU(), nn.Linear(hidden, 10))


def size(kind):
    return sum(p.numel() for p in network(kind).parameters())


@torch.no_grad()
def error(net, x, y):
    return 1 - sum((net(a).argmax(1) == b).sum().item() for a, b in zip(x.split(1000), y.split(1000))) / len(y)


def train(data, kind, n, shuffled, rate, seed, steps=None):
    steps = steps or steps_for(n)
    pick = torch.randperm(len(data["x"]), generator=torch.Generator().manual_seed(1000 + seed))[:n]
    move = torch.randperm(784, generator=torch.Generator().manual_seed(7)) if shuffled else torch.arange(784)
    x, y = data["x"][pick][:, move], data["y"][pick]
    torch.manual_seed(seed)
    net = network(kind)
    opt = torch.optim.Adam(net.parameters(), lr=rate)
    fall = torch.optim.lr_scheduler.CosineAnnealingLR(opt, steps)
    for _ in range(steps):
        b = torch.randint(n, (BATCH,))
        opt.zero_grad()
        nn.functional.cross_entropy(net(x[b]), y[b]).backward()
        opt.step()
        fall.step()
    return dict(valid=error(net, data["vx"][:, move], data["vy"]), test=error(net, data["tx"][:, move], data["ty"]),
                train=error(net, x, y))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--out", default="learning_curves.jsonl")
    ap.add_argument("--kinds", default="conv,conv-stride,full,full-4x")
    ap.add_argument("--shuffled", default="0,1")
    ap.add_argument("--sizes", default=",".join(map(str, SIZES)))
    a = ap.parse_args()
    torch.set_num_threads(int(os.environ.get("OMP_NUM_THREADS", 1)))
    data = load(a.data)
    out = Path(a.out)
    key = lambda r: (r["kind"], r["n"], r["shuffled"], r["rate"], r["seed"])

    def run(kind, n, shuffled, rate, seed):
        done = {key(r): r for r in map(json.loads, out.read_text().splitlines())} if out.exists() else {}
        if (kind, n, shuffled, rate, seed) in done:
            return done[kind, n, shuffled, rate, seed]
        t = time.time()
        r = dict(kind=kind, n=n, shuffled=shuffled, rate=rate, seed=seed, steps=steps_for(n), **train(data, kind, n, shuffled, rate, seed))
        with out.open("a") as f:
            f.write(json.dumps(r) + "\n")
        print(r, f"{time.time() - t:.0f} s", flush=True)
        return r

    for n in map(int, a.sizes.split(",")):
        for shuffled in map(bool, map(int, a.shuffled.split(","))):
            for kind in a.kinds.split(","):
                for rate in RATES:
                    for seed in SEEDS:
                        run(kind, n, shuffled, rate, seed)


if __name__ == "__main__":
    print({k: size(k) for k in ("conv", "conv-average", "conv-stride", "full", "full-4x")})
    main()
