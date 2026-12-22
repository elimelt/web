"""Fixture for test/watch-time-odds.test.mjs: weighted logistic regression
fitted by iteratively reweighted least squares in NumPy, a separate
implementation from the figure's Newton solver. statsmodels is not installed
here; its GLM(family=Binomial, var_weights=w) solves the same equations.

  python3 test/watch-time-odds.gen.py > test/watch-time-odds.fixture.json
"""
import json

import numpy as np

def irls(X, y, w, iters=200):
    b = np.zeros(X.shape[1])
    for _ in range(iters):
        mu = 1 / (1 + np.exp(-X @ b))
        W = w * mu * (1 - mu)
        z = X @ b + (y - mu) / (mu * (1 - mu))
        b_new = np.linalg.solve(X.T @ (W[:, None] * X), X.T @ (W * z))
        if np.max(np.abs(b_new - b)) < 1e-13:
            return b_new
        b = b_new
    return b

rng = np.random.default_rng(2016)
cases = []
while len(cases) < 60:
    logs = []
    for _ in range(2):
        n = int(rng.integers(5, 41))
        k = int(rng.integers(1, n))
        clicked = rng.choice(n, size=k, replace=False)
        log = [None] * n
        for i in clicked:
            log[int(i)] = int(rng.integers(1, 601))
        logs.append(log)
    rows, y, w = [], [], []
    for v, log in enumerate(logs):
        for t in log:
            rows.append([1.0 if c == v else 0.0 for c in range(2)])
            y.append(0.0 if t is None else 1.0)
            w.append(1.0 if t is None else float(t))
    b = irls(np.array(rows), np.array(y), np.array(w))
    cases.append({"logs": logs, "odds": np.exp(b).tolist()})
print(json.dumps({"generator": "numpy IRLS", "cases": cases}))
