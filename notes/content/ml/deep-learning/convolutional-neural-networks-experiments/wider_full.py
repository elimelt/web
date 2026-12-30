"""Does the network without convolution fail on moved digits for want of weights?

The mlp14+moved run of last_layer.py, and the same network with 128 hidden
units (101,770 weights) for the same 6 rounds, or with its 14 for 24 rounds.

Run: python wider_full.py --data mnist.npz        (a few minutes, one core)
"""

import argparse
import json
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn

import last_layer
from last_layer import init, move, predict, train

HERE = Path(__file__).resolve().parent


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, required=True)
    d = np.load(ap.parse_args().data)
    images = lambda k: torch.tensor(d[k], dtype=torch.float32)[:, None] / 255
    x, y = images("x_train"), torch.tensor(d["y_train"], dtype=torch.long)
    xt, yt = images("x_test"), torch.tensor(d["y_test"], dtype=torch.long)
    rows = []
    for hidden, epochs in ((128, 6), (14, 24)):
        for seed in range(3):
            last_layer.EPOCHS = epochs
            torch.manual_seed(seed)
            net = init(nn.Sequential(nn.Flatten(), nn.Linear(784, hidden), nn.ReLU(), nn.Linear(hidden, 10)))
            train(net, x, y, seed, reach=4)
            right = lambda s: (predict(net, move(xt, 0, s)) == yt).float().mean().item()
            rows.append({
                "hidden": hidden, "epochs": epochs, "seed": seed,
                "params": sum(p.numel() for p in net.parameters()),
                "accuracy": {str(s): (right(s) + right(-s)) / 2 for s in (0, 2, 4, 6)},
            })
            print(json.dumps(rows[-1]), flush=True)
            (HERE / "wider_full.json").write_text(json.dumps(rows, indent=1) + "\n")


if __name__ == "__main__":
    main()
