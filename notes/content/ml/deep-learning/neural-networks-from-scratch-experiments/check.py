"""The gradient check of the note, and what it says about each planted mistake.

`check` is the function printed in the note. The rest runs it on the network
of the page's figure (seed 0 before training, 64-64-10, on the first 8 training
images), in float64 and float32, and writes what the figure needs:
  notes/src/figures/ml/deep-learning/neural-networks-from-scratch/broken/net.json        weights and images
  .../broken/reference.json  derivatives and counts the figure's own model must reproduce
Run: python check.py > results/check.txt
"""
import base64
import json
from pathlib import Path
from types import SimpleNamespace

import numpy as np

from mistakes import MISTAKES, load


def check(net, p, X, y, h=1e-5):
    slopes = net.backward(p, X, y)
    wrong = {}
    for name, array in p.items():
        numeric = np.zeros_like(array)
        for i in np.ndindex(array.shape):
            keep = array[i]
            array[i] = keep + h
            up = net.loss(p, X, y)
            array[i] = keep - h
            down = net.loss(p, X, y)
            array[i] = keep
            numeric[i] = (up - down) / (2 * h)
        gap = abs(slopes[name] - numeric)
        size = np.maximum(abs(slopes[name]), abs(numeric))
        wrong[name] = gap > 1e-4 * size + 1e-9
    return wrong


def sizes(net, p, X, y, h):
    """Relative errors of every derivative that isn't zero on both sides, and for
    each whether some unit's sum changed sign between w - h and w + h."""
    slopes, out, crossed, count = net.backward(p, X, y), [], [], 0
    active = lambda: net.forward(p, X)[0] > 0
    for name, array in p.items():
        for i in np.ndindex(array.shape):
            keep = array[i]
            array[i] = keep + h
            up, on_up = net.loss(p, X, y), active()
            array[i] = keep - h
            down, on_down = net.loss(p, X, y), active()
            array[i] = keep
            n, a = (up - down) / (2 * h), slopes[name][i]
            count += 1
            if max(abs(a), abs(n)) > 1e-9:
                out.append(abs(a - n) / max(abs(a), abs(n)))
                crossed.append(bool((on_up != on_down).any()))
    return np.array(out), np.array(crossed), count


if __name__ == "__main__":
    from sklearn.datasets import load_digits
    from sklearn.model_selection import train_test_split

    from train_broken import start

    raw, labels = load_digits(return_X_y=True)
    tr, _, ytr, _ = train_test_split(raw, labels, test_size=0.25, stratify=labels, random_state=0)
    mu, sd = tr.mean(axis=0), tr.std(axis=0) + 1e-8
    X, y = (tr[:8] - mu) / sd, ytr[:8]
    # float32 values, so that the page can hold exactly the same numbers
    X = X.astype(np.float32).astype(np.float64)
    p = {k: v.astype(np.float32).astype(np.float64) for k, v in start(0).items()}

    b64 = lambda a: base64.b64encode(np.ascontiguousarray(a, dtype="<f4").tobytes()).decode()
    reference = {}
    total = {k: v.size for k, v in p.items()}
    print("labels", y.tolist(), "| pixels black in every training image", int((tr.max(axis=0) == 0).sum()),
          "| loss", round(float(load().loss(p, X, y)), 4))
    for name in (None, *MISTAKES):
        net = load(name)
        wrong = check(net, p, X, y)
        g = net.backward(p, X, y)
        reference[name or "none"] = {
            "loss": float(net.loss(p, X, y)),
            "wrong": {k: int(v.sum()) for k, v in wrong.items()},
            "sum": {k: float(np.sum(v + 0 * p[k])) for k, v in g.items()},
            "square": {k: float(np.sum((v + 0 * p[k]) ** 2)) for k, v in g.items()},
        }
        print(f"{name or 'none':8s}", " ".join(f"{k} {int(v.sum())}/{total[k]}" for k, v in wrong.items()))

    right = load()
    # The same mistake in loss and backward: both read every label as the next digit.
    shifted = SimpleNamespace(loss=lambda p, X, y: right.loss(p, X, (y + 1) % 10),
                              backward=lambda p, X, y: right.backward(p, X, (y + 1) % 10))
    print("labels shifted in both", sum(int(v.sum()) for v in check(shifted, p, X, y).values()), "wrong of", sum(total.values()))
    for h in (1e-3, 1e-4, 1e-5, 1e-6, 1e-7):
        e, c, n = sizes(right, p, X, y, h)
        print(f"float64 h={h:g}: {n} derivatives, {n - e.size} zero on both sides; of the rest "
              f"median error {np.median(e):.1e}, largest {e.max():.1e}; "
              f"{(e > 1e-2).sum()} off by over 1%, {((e > 1e-2) & c).sum()} of them where a unit crosses 0")
    g = np.concatenate([np.abs(v).ravel() for v in right.backward(p, X, y).values()])
    p32 = {k: v.astype(np.float32) for k, v in p.items()}
    X32 = X.astype(np.float32)
    lo = right.loss(p32, X32, y)
    print(f"float32: loss {lo:.4f} {lo.dtype}, spacing there {np.spacing(lo):.2e}, median derivative {np.median(g[g > 1e-9]):.2e}, "
          f"so the loss moves by {2e-5 * np.median(g[g > 1e-9]):.1e} at h=1e-5")
    for h in (1e-5, 1e-4, 1e-3, 1e-2):
        e, c, _ = sizes(right, p32, X32, y, np.float32(h))
        w = check(right, p32, X32, y, np.float32(h))
        print(f"float32 h={h:g}: median error {np.median(e):.1e}, share over 1e-4 {np.mean(e > 1e-4):.2f}, over 1e-2 {np.mean(e > 1e-2):.2f}; "
              f"a unit crosses 0 for {c.sum()} of {len(c)}; "
              "marked wrong " + " ".join(f"{k} {int(v.sum())}/{total[k]}" for k, v in w.items()))
    print("numpy", np.__version__)

    out = Path(__file__).resolve().parents[4] / "src/figures/ml/deep-learning/neural-networks-from-scratch/broken"
    out.mkdir(parents=True, exist_ok=True)
    (out / "net.json").write_text(json.dumps(
        {"W1": b64(p["W1"]), "W2": b64(p["W2"]), "X": b64(X), "y": y.tolist()}, separators=(",", ":")))
    (out / "reference.json").write_text(json.dumps(reference, indent=1) + "\n")
