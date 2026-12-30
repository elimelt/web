"""attention.py against the trained model's own forward pass, and one_more against attention.

  python test_attention.py --weights DIR --data input.txt
"""

import argparse
from pathlib import Path

import numpy as np

import decoder_lab as D
from attention import attention, one_more
from lookahead import H, weights

ap = argparse.ArgumentParser()
ap.add_argument("--weights", required=True)
ap.add_argument("--data", default="input.txt")
a = ap.parse_args()
p = {k: v.astype(np.float64) for k, v in weights(Path(a.weights) / "causal-s0.npz").items()}
_, val, _ = D.load(a.data)
_, cache = D.forward(p, val[None, :64], H, cache=True)
worst = 0
for l, (x, _, q, k, v, _, y, *_) in enumerate(cache[1]):
    W, b = np.split(p[f"{l}.qkv.w"], 3, 1), np.split(p[f"{l}.qkv.b"], 3)
    x1 = np.hstack([x[0], np.ones((64, 1))])  # the lab's projections have a bias: carry it as a column of ones
    for h in range(H):
        part = slice(16 * h, 16 * h + 16)
        Wq, Wk, Wv = (np.vstack([w[:, part], c[None, part]]) for w, c in zip(W, b))
        got = attention(x1, Wq, Wk, Wv)
        worst = max(worst, np.abs(got - y[0][:, part]).max())
        K = V = np.zeros((0, 16))
        for t in range(64):
            row, K, V = one_more(x1[t], Wq, Wk, Wv, K, V)
            worst = max(worst, np.abs(row - got[t]).max())
print("largest difference", worst)
assert worst < 1e-12
