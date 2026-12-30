"""What reaches each layer of a 30-layer ReLU network before any training.

For the two initializations of depth_init.py (same seeds, data and network),
the RMS over units and training images of what came in to each weight layer
and of the blame dL/dz that came back to it, for one image's own loss.
Run: python depth_signal.py > results/depth_signal.txt
"""
import json

import numpy as np
from sklearn.datasets import load_digits
from sklearn.model_selection import train_test_split

L, WIDTH, SEEDS = 30, 128, range(5)
X, y = load_digits(return_X_y=True)
rms = lambda a: float(np.sqrt((a ** 2).mean()))


def measure(scheme, seed):
    Xtr, _, ytr, _ = train_test_split(X, y, test_size=0.25, stratify=y, random_state=seed)
    a = (Xtr - Xtr.mean(0)) / (Xtr.std(0) + 1e-8)
    dims = [64] + [WIDTH] * L + [10]
    rng = np.random.default_rng(seed)
    Ws = [rng.normal(0.0, np.sqrt(2 / n if scheme == "he" else 2 / (n + m)), size=(m, n))
          for n, m in zip(dims[:-1], dims[1:])]
    came, zs = [], []
    for k, W in enumerate(Ws):
        came.append(a)
        zs.append(a @ W.T)
        a = np.maximum(zs[-1], 0) if k < L else zs[-1]
    e = np.exp(a - a.max(1, keepdims=True))
    d = e / e.sum(1, keepdims=True) - np.eye(10)[ytr]
    blame = [d]
    for k in range(L, 0, -1):
        d = (d @ Ws[k]) * (zs[k - 1] > 0)
        blame.append(d)
    return {"came": [rms(c) for c in came], "blame": [rms(b) for b in blame[::-1]],
            "gradW": [rms(b.T @ c / len(c)) for b, c in zip(blame[::-1], came)]}


out = {s: [measure(s, seed) for seed in SEEDS] for s in ("he", "xavier")}
old = json.load(open("results/depth_init.json"))
for s, runs in out.items():
    for seed, r in enumerate(runs):  # the activations depth_init.py saw
        assert np.allclose(r["came"][1:], old[f"{s}/{seed}"]["rms"], rtol=1e-6)
    for key in ("came", "blame", "gradW"):
        g = np.exp(np.log([r[key] for r in runs]).mean(0))
        print(f"{s:6s} {key:5s} layer 1 {g[0]:.2e}  2 {g[1]:.2e}  16 {g[15]:.2e}  30 {g[29]:.2e}  31 {g[30]:.2e}")
print("numpy", np.__version__)
json.dump(out, open("results/depth_signal.json", "w"), separators=(",", ":"))
