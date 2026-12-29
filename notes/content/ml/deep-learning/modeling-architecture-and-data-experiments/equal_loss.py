"""Every size that reaches the same loss, and what each costs to train and serve.

The loss surface is L = E + A/N^alpha + B/D^beta with the constants of
Besiroglu et al. (2024), Table 1. Training N parameters on D tokens takes
6ND FLOPs, and serving S tokens takes 2NS.

    python equal_loss.py > equal_loss.json

The figure's own code is tested against this file.
"""
import json

import numpy as np

E, A, B, a, b = 1.8172, 482.01, 2085.43, .3478, .3658
MODELS = {"GPT-3": (175e9, 300e9), "Gopher": (280e9, 300e9), "Chinchilla": (70e9, 1.4e12),
          "LLaMA-7B": (7e9, 1e12), "Llama 2-70B": (70e9, 2e12)}
VOLUMES = [0, 1e11, 3e11, 1e12, 3e12, 1e13, 3e13, 1e14]
SIZES = [3.5e9, 7e9, 14e9, 28e9, 65e9, 280e9]


def loss(n, d):
    return E + A / n ** a + B / d ** b


def tokens(n, l):
    room = l - E - A / np.asarray(n, float) ** a
    return np.where(room > 0, B / np.where(room > 0, room, 1), np.inf) ** (1 / b)


def cheapest(l, served):
    """By brute force over two million sizes."""
    n = np.logspace(9, 13, 2_000_001)
    total = 6 * n * tokens(n, l) + 2 * n * served
    i = np.argmin(total)
    return dict(n=n[i], d=float(tokens(n[i], l)), total=total[i])


out = {}
for name, (n, d) in MODELS.items():
    l = loss(n, d)
    best = cheapest(l, 0)
    ratio = [(6 * n * d + 2 * n * s) / cheapest(l, s)["total"] for s in VOLUMES]
    out[name] = dict(n=n, d=d, loss=l, train=6 * n * d, wall=(A / (l - E)) ** (1 / a), cheapest=[cheapest(l, s) for s in VOLUMES],
                     times_cheapest=ratio, tokens_at={f"{k:g}": float(tokens(k, l)) if np.isfinite(tokens(k, l)) else None for k in SIZES},
                     half_size_tokens=float(tokens(n / 2, l)), double_size_tokens=float(tokens(2 * n, l)),
                     paid_back_after=(6 * n * d - best["total"]) / (2 * (best["n"] - n)) if best["n"] > n * 1.001 else None)
g = ((a * A) / (b * B)) ** (1 / (a + b))
c = 6 * (7e9 / g) ** ((a + b) / b)
out["7B is best for"] = dict(flops=c, tokens=c / 6 / 7e9)
out["volumes"] = VOLUMES
print(json.dumps(out, indent=1))
