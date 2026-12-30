"""What exceptions cost embeddings: reference answers for the figure, and the
40 by 40 table in the text.

The figure solves its fit in closed form. Here the same objective is solved the way a
library would: alternating least squares on the pairs that were shown, from many random
starts, keeping the best. Writes reference.json, which the figure's tests read.
"""
import json
from pathlib import Path

import numpy as np

L2 = 0.02
UNSEEN = (3, 4)


def ring(n):
    angle = 2 * np.pi * np.arange(n) / n
    return 1.6 * np.cos(angle[:, None] - angle[None])


def als(table, seen, d, starts=30, rounds=6000):
    rng = np.random.default_rng(0)
    ridge = L2 * np.eye(d)
    u = rng.normal(size=(starts, len(table), d))
    v = rng.normal(size=(starts, len(table), d))

    def solve(fixed, target, mask):
        gram = np.einsum("skd,ik,ske->side", fixed, mask, fixed) + ridge
        return np.linalg.solve(gram, np.einsum("skd,ik,ik->sid", fixed, mask, target)[..., None])[..., 0]

    before = np.inf
    for step in range(rounds):
        u = solve(v, table, seen)
        v = solve(u, table.T, seen.T)
        if step % 100 == 99:
            fit = u @ v.transpose(0, 2, 1)
            cost = (seen * (fit - table) ** 2).sum((1, 2)) / 2 + L2 / 2 * ((u**2).sum((1, 2)) + (v**2).sum((1, 2)))
            if before - cost.min() < 1e-12:
                break
            before = cost.min()
    return fit[cost.argmin()], cost.min()


cases = [
    ([], 2), ([(6, 2)], 2), ([(6, 2)], 3), ([(6, 2), (1, 5)], 2), ([(6, 2), (1, 5)], 3), ([(6, 2), (1, 5)], 4),
    ([(6, 2), (6, 3), (6, 1), (6, 6)], 3), ([(6, 2), (0, 0), (1, 5), (7, 4)], 6),
]
likes, seen = ring(8), np.ones((8, 8))
seen[UNSEEN] = 0
out = []
for exceptions, d in cases:
    asked = likes.copy()
    for r, c in exceptions:
        asked[r, c] = -1.6 if likes[r, c] > 1e-9 else 1.6
    fit, cost = als(asked, seen, d)
    off = seen * np.abs(fit - asked)
    out.append({"exceptions": exceptions, "d": d, "cost": round(float(cost), 6), "fit": fit.round(4).tolist()})
    print(f"{d} numbers, {exceptions}: {(off > 0.1).sum()} wrong, worst {off.max():.2f},",
          "exceptions", [f"{fit[e]:.2f}/{asked[e]:.1f}" for e in exceptions], f"never shown {fit[UNSEEN]:.2f}")
Path(__file__).with_name("reference.json").write_text(json.dumps(out))

print("\n20 scattered exceptions of 3 in a 40 by 40 table, best fit by d numbers (truncated SVD)")
n, m = 40, 20
likes = ring(n)
for seed in range(5):
    rng = np.random.default_rng(seed)
    r, c = rng.permutation(n)[:m], rng.permutation(n)[:m]
    asked = likes.copy()
    asked[r, c] += 3
    u, s, vt = np.linalg.svd(asked)
    line = []
    for d in (2, 8, 16, 22):
        fit = (u[:, :d] * s[:d]) @ vt[:d]
        off = np.abs(fit - asked)
        off[r, c] = 0
        line.append(f"{d}: {(fit - likes)[r, c].mean():.2f} of 3, {(off > 0.1).sum() / (n * n - m):.0%} of others off")
    print(f"seed {seed}, rank {np.linalg.matrix_rank(asked)}; " + "; ".join(line))
