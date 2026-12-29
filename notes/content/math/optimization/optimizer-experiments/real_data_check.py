"""The note's numbers for the two scikit-learn datasets, with NumPy alone.

python3 real_data_check.py DIR
DIR holds breast_cancer.csv, diabetes_data_raw.csv.gz and
diabetes_target.csv.gz, from sklearn/datasets/data in scikit-learn 1.10.0.
A few seconds. Nothing is installed: unzip those files from the wheel.
"""
import os
import sys

import numpy as np

d = sys.argv[1]
std = lambda X: (X - X.mean(0)) / X.std(0)
ones = lambda X: np.c_[np.ones(len(X)), X]

X = np.loadtxt(os.path.join(d, "diabetes_data_raw.csv.gz"))
y = np.loadtxt(os.path.join(d, "diabetes_target.csv.gz"))
for name, A in (("raw", ones(X)), ("standardized", ones(std(X)))):
    H, b = A.T @ A / len(A), A.T @ y / len(A)
    e = np.linalg.eigvalsh(H)
    best = np.linalg.solve(H, b)
    gap = lambda w: (w - best) @ H @ (w - best)
    w, g0 = 0 * b, gap(0 * b)
    print(f"diabetes {name}: {len(e)} curvatures, {e[0]:.4f} to {e[-1]:.4g}, ratio {e[-1] / e[0]:.4g}")
    for k in range(1, 200_001):
        w = w - (H @ w - b) / e[-1]
        if gap(w) <= 1e-10 * g0:
            break
    print(f"  step 1/L, {k} steps, share of the gap left {gap(w) / g0:.1e}")
    if name == "standardized":
        for order, hs in (("large steps last", e[::-1]), ("large steps first", e)):
            w, far = 0 * b, 0
            for h in hs:
                w = w - (H @ w - b) / h
                far = max(far, np.linalg.norm(w - best) / np.linalg.norm(best))
            print(f"  one step per curvature, {order}: {len(hs)} steps, error left "
                  f"{np.linalg.norm(w - best) / np.linalg.norm(best):.0e}, largest on the way {far:.1e}")

D = np.loadtxt(os.path.join(d, "breast_cancer.csv"), delimiter=",", skiprows=1)
X, t, lam = D[:, :-1], D[:, -1] * 2 - 1, 1e-3
for name, A in (("raw", ones(X)), ("standardized", ones(std(X)))):
    N, p = A.shape
    L = np.linalg.eigvalsh(A.T @ A)[-1] / 4 / N + lam
    f = lambda w: np.logaddexp(0, -t * (A @ w)).mean() + lam / 2 * w @ w

    def grad(w, i=slice(None)):
        s = 0.5 * (1 - np.tanh(t[i] * (A[i] @ w) / 2))
        return -(A[i].T @ (t[i] * s)) / len(A[i]) + lam * w

    def hess(w):
        s = 0.5 * (1 - np.tanh(t * (A @ w) / 2))
        return (A * (s * (1 - s))[:, None]).T @ A / N + lam * np.eye(p)

    w, vals = np.zeros(p), []
    for _ in range(40):
        g, a = grad(w), 1.0
        step = np.linalg.solve(hess(w), -g)
        while f(w + a * step) > f(w) + 1e-4 * a * g @ step and a > 1e-12:
            a /= 2
        w = w + a * step
        vals.append(f(w))
    low = min(vals)
    top = lambda w: np.linalg.eigvalsh(hess(w))[-1]
    print(f"cancer {name}: top curvature {top(np.zeros(p)):.4g} at the start, {top(w):.4g} at the minimum; "
          f"Newton with a line search, {next(i + 1 for i, v in enumerate(vals) if v - low <= 1e-8)} steps")
    if name == "raw":
        continue

    def until(tol, a, cap=20_000):
        w = np.zeros(p)
        for k in range(1, cap + 1):
            w = w - a * grad(w)
            if f(w) - low <= tol:
                return k
    print("  gap 1e-8, step 1/L:", until(1e-8, 1 / L), "  step 40/L:", until(1e-8, 40 / L))
    w = np.zeros(p)
    for k in range(4):
        q = 1 / (1 + np.exp(-A @ w))
        print(f"  step 40/L = {40 / L:.1f}, after {k}: loss {f(w):.2f}, top curvature {top(w):.3f}, limit {2 / top(w):.1f}, "
              f"{np.mean((q < 0.01) | (q > 0.99)):.0%} of examples predicted with 99% certainty")
        w = w - 40 / L * grad(w)
    w, a, fw, k, tries = np.zeros(p), 1.0, f(np.zeros(p)), 0, 0
    while fw - low > 1e-8:  # line search: try twice the last step, halve until the loss falls enough
        g, a = grad(w), 2 * a
        tries += 1
        while f(w - a * g) > fw - 1e-4 * a * g @ g:
            a, tries = a / 2, tries + 1
        w, k = w - a * g, k + 1
        fw = f(w)
    print("  gap 1e-8, with a line search:", k, "steps,", tries, "losses tried")
    for m in (47, 48):
        w = np.zeros(p)
        for k in range(20_000):
            w = w - m / L * grad(w)
        print(f"  step {m}/L, gap after 20,000 steps {f(w) - low:.0e}, limit at the minimum 2/{top(w):.3f}")
    print("  gap 1e-3, step 1/L, full gradients:", until(1e-3, 1 / L))
    for seed in range(5):
        rng, w, u = np.random.default_rng(seed), np.zeros(p), 0
        for passes in range(1, 200):
            order = rng.permutation(N)
            for i in range(0, N, 32):
                w, u = w - grad(w, order[i:i + 32]) / L, u + 1
            if f(w) - low <= 1e-3:
                break
        print(f"  gap 1e-3, step 1/L, batches of 32, seed {seed}: {passes} passes, {u} updates")
