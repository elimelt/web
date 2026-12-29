"""Which part of a small CNN minds where a digit is?

Every network is trained the same way on MNIST and scored on test digits moved
sideways by whole pixels. The convolutions are those of ../cnn-mnist/cnn_mnist.py
(5x5, 1 -> 8 maps, pool, 5x5, 8 -> 16 maps, pool). What follows them varies:

  flat          a weight for each of the 16 x 7 x 7 values      (11,274 in all)
  flat+moved    the same, trained on digits moved up to 4 px    (11,274)
  mean          the average of each of the 16 maps               (3,594)
  conv3+mean    a third 5x5 convolution, 16 -> 18, then averages (10,832)
  conv3+moved   the same, trained on digits moved up to 4 px    (10,832)
  mlp14         no convolution: 14 hidden units                 (11,140)
  mlp14+moved   the same, trained on digits moved up to 4 px    (11,140)
  refit         flat's own convolutions, frozen; only the last layer is
                trained again, on digits moved up to 4 px       (7,850 trained)

Run: python last_layer.py --data mnist.npz --seed 0   (then 1 and 2)
     python last_layer.py --merge
"""

import argparse
import copy
import json
import platform
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

HERE = Path(__file__).resolve().parent
SHIFTS = list(range(-8, 9))
EPOCHS = 6


class Net(nn.Module):
    def __init__(self, head):
        super().__init__()
        self.conv1 = nn.Conv2d(1, 8, 5, padding=2)
        self.conv2 = nn.Conv2d(8, 16, 5, padding=2)
        self.conv3 = nn.Conv2d(16, 18, 5, padding=2) if head == "conv3" else None
        self.out = nn.Linear({"flat": 784, "mean": 16, "conv3": 18}[head], 10)
        self.average = head != "flat"

    def features(self, x):
        x = F.max_pool2d(F.relu(self.conv1(x)), 2)
        x = F.max_pool2d(F.relu(self.conv2(x)), 2)
        return x if self.conv3 is None else F.relu(self.conv3(x))

    def forward(self, x):
        x = self.features(x)
        return self.out(x.mean((2, 3)) if self.average else x.flatten(1))


def mlp():
    return nn.Sequential(nn.Flatten(), nn.Linear(784, 14), nn.ReLU(), nn.Linear(14, 10))


def init(net):
    """He initialization and zero biases, as in cnn_mnist.py."""
    for m in net.modules():
        if isinstance(m, (nn.Conv2d, nn.Linear)):
            nn.init.normal_(m.weight, 0, (2 / m.weight[0].numel()) ** 0.5)
            nn.init.zeros_(m.bias)
    return net


def move(x, dy, dx):
    """Whole pixels, background moves in. Whatever leaves the frame is lost."""
    h, w = x.shape[-2:]
    out = torch.zeros_like(x)
    out[..., max(dy, 0) : h + min(dy, 0), max(dx, 0) : w + min(dx, 0)] = x[
        ..., max(-dy, 0) : h + min(-dy, 0), max(-dx, 0) : w + min(-dx, 0)
    ]
    return out


def move_each(x, reach, gen):
    """Every image of the batch by its own random dy, dx in -reach..reach."""
    n, _, h, w = x.shape
    d = torch.randint(-reach, reach + 1, (n, 2), generator=gen)
    padded = F.pad(x, (reach,) * 4)
    r = torch.arange(h)[None, :] + reach - d[:, :1]
    c = torch.arange(w)[None, :] + reach - d[:, 1:]
    return padded[torch.arange(n)[:, None, None], 0, r[:, :, None], c[:, None, :]][:, None]


def train(net, x, y, seed, reach=0, only=None):
    gen = torch.Generator().manual_seed(1000 + seed)
    params = list(only.parameters() if only else net.parameters())
    opt = torch.optim.SGD(params, lr=0.05, momentum=0.9)
    for epoch in range(EPOCHS):
        for g in opt.param_groups:
            g["lr"] = 0.05 * 0.5 * (1 + np.cos(np.pi * epoch / EPOCHS))
        total = 0.0
        for idx in torch.randperm(len(x), generator=gen).split(128):
            xb = move_each(x[idx], reach, gen) if reach else x[idx]
            loss = F.cross_entropy(net(xb), y[idx])
            opt.zero_grad()
            loss.backward()
            opt.step()
            total += loss.item() * len(idx)
        print(f"    epoch {epoch + 1}: loss {total / len(x):.4f}", flush=True)
    return net


@torch.no_grad()
def predict(net, x):
    return torch.cat([net(b).argmax(1) for b in x.split(1000)])


def score(net, x, y):
    base = predict(net, x)
    turned = torch.zeros(len(x), dtype=bool)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        turned |= predict(net, move(x, dy, dx)) != base
    return {
        "params": sum(p.numel() for p in net.parameters()),
        "accuracy": {str(d): (predict(net, move(x, 0, d)) == y).float().mean().item() for d in SHIFTS},
        "changed_by_one_px_any_of_four_ways": turned.float().mean().item(),
        "wrong_at_0": int((base != y).sum()),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--merge", action="store_true")
    ap.add_argument("--save", type=Path, help="folder for the trained weights")
    args = ap.parse_args()
    if args.merge:
        return merge()

    d = np.load(args.data)
    images = lambda k: torch.tensor(d[k], dtype=torch.float32)[:, None] / 255
    x, y = images("x_train"), torch.tensor(d["y_train"], dtype=torch.long)
    xt, yt = images("x_test"), torch.tensor(d["y_test"], dtype=torch.long)

    result, nets = {}, {}
    plan = [("flat", 0), ("flat", 4), ("mean", 0), ("conv3", 0), ("conv3", 4), ("mlp14", 0), ("mlp14", 4)]
    for head, reach in plan:
        name = {"conv3": "conv3+mean"}.get(head, head) if not reach else f"{head}+moved"
        torch.manual_seed(args.seed)
        net = init(mlp() if head == "mlp14" else Net(head))
        print(name, flush=True)
        nets[name] = train(net, x, y, args.seed, reach)
        result[name] = score(net, xt, yt)
        print("   ", json.dumps(result[name]), flush=True)

    refit = copy.deepcopy(nets["flat"])
    torch.manual_seed(args.seed)
    init(refit.out)
    print("refit", flush=True)
    result["refit"] = score(train(refit, x, y, args.seed, 4, only=refit.out), xt, yt)
    nets["refit"] = refit

    ink = xt.sum((1, 2, 3))
    result["ink_lost"] = {str(s): (1 - move(xt, 0, s).sum((1, 2, 3)) / ink).mean().item() for s in SHIFTS}
    result["environment"] = {"torch": torch.__version__, "python": platform.python_version(), "epochs": EPOCHS}
    (HERE / f"last_layer_seed{args.seed}.json").write_text(json.dumps(result, indent=1) + "\n")
    if args.save:
        for name, net in nets.items():
            torch.save(net.state_dict(), args.save / f"{name}-{args.seed}.pt")


def merge():
    runs = [json.loads(p.read_text()) for p in sorted(HERE.glob("last_layer_seed*.json"))]
    print(f"{len(runs)} seeds; accuracy in %, left and right averaged, then mean (min to max) of the seeds")
    for name, first in runs[0].items():
        if "accuracy" not in first:
            continue
        cells = []
        for s in (0, 1, 2, 3, 4, 5, 6, 8):
            v = [50 * (r[name]["accuracy"][str(s)] + r[name]["accuracy"][str(-s)]) for r in runs]
            cells.append(f"{s}px {np.mean(v):.1f} ({min(v):.1f}-{max(v):.1f})")
        c = [100 * r[name]["changed_by_one_px_any_of_four_ways"] for r in runs]
        print(f"{name:12} {first['params']:6,}  " + "  ".join(cells) + f"  1px changes {np.mean(c):.1f}")
    print("ink lost, %:", {k: round(100 * v, 2) for k, v in runs[0]["ink_lost"].items()})


if __name__ == "__main__":
    main()
