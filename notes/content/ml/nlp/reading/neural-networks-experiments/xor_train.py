"""Train tiny ReLU networks on XOR from random starts and see which get there.

    python3 xor_train.py            # writes xor.json

Each run: h hidden ReLU units, one sigmoid output, weights drawn from a
standard normal, biases 0, full-batch Adam (0.9, 0.999, 1e-8) on the four
inputs. 1,000 starts per size and seed, trained side by side. For every start
we also ask, before and after training, whether *some* output line would split
the classes where the hidden layer puts them. The last rows put other bends
in place of ReLU, from the same starts.
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.optimize import linprog

X = np.array([[0, 0], [0, 1], [1, 0], [1, 1.0]])
Y = np.array([0, 1, 1, 0.0])
SIGN = 2 * Y - 1


# each bend with its slope
BENDS = {
    "relu": (lambda z: np.maximum(z, 0), lambda z: (z > 0) * 1.0),
    "leaky relu": (lambda z: np.where(z > 0, z, .1 * z),
                   lambda z: np.where(z > 0, 1, .1)),
    "tanh": (np.tanh, lambda z: 1 - np.tanh(z) ** 2),
}


def hidden(W, b, bend="relu"):
    return BENDS[bend][0](W @ X.T + b)


def separable(H):
    """H is (units, 4). Is there v, c with sign * (v . h + c) >= 1?"""
    A = -SIGN[:, None] * np.column_stack([H.T, np.ones(4)])
    r = linprog(np.zeros(A.shape[1]), A_ub=A, b_ub=-np.ones(4),
                bounds=(None, None), method="highs")
    return r.status == 0


def floor(H, tol=1e-3):
    """The least loss any later layer can reach. Inputs on one point get one
    probability, at best the share of them whose answer is 1."""
    loss, left = 0.0, set(range(4))
    while left:
        i = min(left)
        g = [j for j in left if np.abs(H[:, j] - H[:, i]).max() < tol]
        left -= set(g)
        p = Y[g].mean()
        if 0 < p < 1:
            loss -= len(g) * (p * np.log(p) + (1 - p) * np.log(1 - p)) / 4
    return loss


def train(h, n, steps, lr, seed, bend="relu"):
    act, slope = BENDS[bend]
    r = np.random.default_rng([seed, h])
    P = [r.standard_normal((n, h, 2)), np.zeros((n, h, 1)),
         r.standard_normal((n, 1, h)), np.zeros((n, 1, 1))]
    start = [p.copy() for p in P]
    m = [0 * p for p in P]
    v = [0 * p for p in P]
    for t in range(1, steps + 1):
        W, b, u, c = P
        z = W @ X.T + b
        H = act(z)
        s = u @ H + c
        e = (1 / (1 + np.exp(-s)) - Y) / 4
        D = (u.transpose(0, 2, 1) @ e) * slope(z)
        G = [D @ X, D.sum(2, keepdims=True),
             e @ H.transpose(0, 2, 1), e.sum(2, keepdims=True)]
        for i in range(4):
            m[i] = .9 * m[i] + .1 * G[i]
            v[i] = .999 * v[i] + .001 * G[i] ** 2
            step = m[i] / (1 - .9 ** t)
            P[i] = P[i] - lr * step / (np.sqrt(v[i] / (1 - .999 ** t)) + 1e-8)
    return start, P


def summary(h, seed, n=1000, steps=5000, lr=.02, bend="relu", check=True):
    start, P = train(h, n, steps, lr, seed, bend)
    W, b, u, c = P
    s = (u @ hidden(W, b, bend) + c)[:, 0]
    right = ((s > 0) == (Y > 0)).sum(1)
    loss = np.logaddexp(0, -SIGN * s).mean(1)
    out = dict(h=h, seed=seed, bend=bend, steps=steps, lr=lr, n=n,
               solved=int((right == 4).sum()),
               right=np.bincount(right, minlength=5).tolist(),
               solved_loss_max=round(float(loss[right == 4].max()), 4))
    vals, k = np.unique(np.round(loss[right < 4], 2), return_counts=True)
    out["stuck_loss"] = {str(a): int(q) for a, q in zip(vals, k) if q > 4}
    if check:
        H0 = hidden(start[0], start[1], bend)
        H1 = hidden(W, b, bend)
        before = np.array([separable(H) for H in H0])
        after = np.array([separable(H) for H in H1])
        ok = right == 4
        low = np.array([floor(H) for H in H1])
        near = np.abs(loss - low) < .005
        out.update(separable_at_start=int(before.sum()),
                   solved_from_separable=int((ok & before).sum()),
                   solved_from_not=int((ok & ~before).sum()),
                   # stuck runs whose whole loss is the price of merging
                   stuck_at_floor=int((~ok & near).sum()),
                   stuck_floors={str(a): int(q) for a, q in zip(*np.unique(
                       np.round(low[~ok], 2), return_counts=True))},
                   stuck_and_separable_at_end=int((~ok & after).sum()))
    return out, (start, P, right, loss)


if __name__ == "__main__":
    rows = []
    for h in (2, 3, 4, 6, 8, 16):
        for seed in (0, 1, 2):
            rows.append(summary(h, seed)[0])
            print(rows[-1], flush=True)
    for lr, steps in ((.002, 5000), (.02, 50000), (.1, 5000)):
        rows.append(summary(2, 0, steps=steps, lr=lr)[0])
        print(rows[-1], flush=True)
    for bend in ("tanh", "leaky relu"):
        for seed in (0, 1, 2):
            rows.append(summary(2, seed, bend=bend)[0])
            print(rows[-1], flush=True)
    rows.append(summary(2, 0, steps=50000, bend="leaky relu")[0])
    print(rows[-1], flush=True)
    Path(__file__).with_name("xor.json").write_text(json.dumps(rows, indent=1))
