"""Iterations and time to tolerance for first- and second-order optimizers on
two real datasets bundled with scikit-learn, with and without feature scaling.

Problems
  lsq      least squares on the diabetes data (442 x 10 + intercept),
           f(w) = ||Xw - y||^2 / (2n); stop when (f - f*) / (f0 - f*) <= 1e-10.
  logreg   L2-regularized logistic regression on the breast-cancer data
           (569 x 30 + intercept), f(w) = mean(log(1 + exp(-s x'w))) + lam/2 ||w||^2,
           lam = 1e-3 (intercept penalized too, so f is lam-strongly convex);
           stop when f - f* <= 1e-8.

Each problem is run on raw features ("raw") and on standardized features
("std", zero mean and unit variance per column). f* comes from Newton's method
run to machine precision.

Deterministic methods: gd (step 1/L or 2/(mu+L) on lsq), armijo (backtracking
line search), heavy ball and nesterov (tuned with the true mu and L of the
problem, or of the Hessian at the optimum for logreg), newton, cg (lsq),
scipy bfgs and l-bfgs-b. Stochastic methods: minibatch SGD with
constant steps 1/L, 1/(4L), 1/(16L) and with step (1/L)/(1 + epoch/10), and
(logreg only) Adam with alpha = 1e-3 and 1e-2; batch 32, several seeds; 2x the
epochs on lsq/std, the only lsq problem run stochastically.

Run (single-threaded BLAS so timings are comparable):
  OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python3 optim_experiments.py \
      --reps 5 --seeds 5 --out results.json
"""
import argparse, json, platform, time

import numpy as np
import scipy
import sklearn
from scipy.optimize import minimize
from sklearn.datasets import load_breast_cancer, load_diabetes

MAX_IT = 200_000


def standardize(X):
    return (X - X.mean(0)) / X.std(0)


def with_intercept(X):
    return np.c_[np.ones(len(X)), X]


# ---------------------------------------------------------------- problems
class LSQ:
    def __init__(self, X, y):
        self.X, self.y, self.n = X, y, len(y)
        self.H = X.T @ X / self.n
        self.b = X.T @ y / self.n
        ev = np.linalg.eigvalsh(self.H)
        self.mu, self.L = ev[0], ev[-1]
        self.wstar = np.linalg.solve(self.H, self.b)
        self.fstar = self.f(self.wstar)
        self.w0 = np.zeros(X.shape[1])
        self.f0 = self.f(self.w0)

    def f(self, w):
        r = self.X @ w - self.y
        return r @ r / (2 * self.n)

    def grad(self, w, idx=None):
        if idx is None:
            return self.H @ w - self.b
        X = self.X[idx]
        return X.T @ (X @ w - self.y[idx]) / len(idx)

    def hess(self, w):
        return self.H

    def done(self, w):
        return (self.f(w) - self.fstar) / (self.f0 - self.fstar) <= 1e-10

    def gap(self, w):
        return (self.f(w) - self.fstar) / (self.f0 - self.fstar)


class LogReg:
    def __init__(self, X, y01, lam=1e-3):
        self.X, self.s, self.lam, self.n = X, 2 * y01 - 1, lam, len(y01)
        d = X.shape[1]
        self.L = np.linalg.eigvalsh(X.T @ X)[-1] / (4 * self.n) + lam
        self.w0 = np.zeros(d)
        w = self.w0.copy()
        for _ in range(100):  # Newton with backtracking to machine precision
            g, H = self.grad(w), self.hess(w)
            p = np.linalg.solve(H, -g)
            t = 1.0
            while self.f(w + t * p) > self.f(w) + 1e-4 * t * (g @ p) and t > 1e-12:
                t *= 0.5
            w = w + t * p
            if np.linalg.norm(g) < 1e-14:
                break
        self.wstar, self.fstar = w, self.f(w)
        ev = np.linalg.eigvalsh(self.hess(w))
        self.mu_loc, self.L_loc = ev[0], ev[-1]
        self.mu = lam

    def f(self, w):
        return np.mean(np.logaddexp(0, -self.s * (self.X @ w))) + self.lam / 2 * w @ w

    def grad(self, w, idx=None):
        X, s = (self.X, self.s) if idx is None else (self.X[idx], self.s[idx])
        z = s * (X @ w)
        sig = 0.5 * (1 - np.tanh(z / 2))  # 1/(1+exp(z)), stable
        return -(X.T @ (s * sig)) / len(s) + self.lam * w

    def hess(self, w):
        p = 0.5 * (1 + np.tanh((self.X @ w) / 2))
        return (self.X * (p * (1 - p))[:, None]).T @ self.X / self.n + self.lam * np.eye(len(w))

    def done(self, w):
        return self.f(w) - self.fstar <= 1e-8

    def gap(self, w):
        return self.f(w) - self.fstar


# ---------------------------------------------------------------- methods
# each returns (iterations, gradient evaluations, function evaluations, reached, final gap)
def gd(P, alpha):
    w = P.w0.copy()
    for k in range(1, MAX_IT + 1):
        w = w - alpha * P.grad(w)
        if not np.all(np.isfinite(w)):
            return k, k, 0, False, float("inf")
        if P.done(w):
            return k, k, k, True, P.gap(w)
    return MAX_IT, MAX_IT, MAX_IT, False, P.gap(w)


def armijo(P, c=1e-4, rho=0.5):
    w, a, nf = P.w0.copy(), 1.0, 0
    fw = P.f(w)
    for k in range(1, MAX_IT + 1):
        g = P.grad(w)
        a = min(a * 2, 1e6)  # try a larger step each iteration, then backtrack
        while True:
            wn = w - a * g
            fn = P.f(wn); nf += 1
            if fn <= fw - c * a * (g @ g):
                break
            a *= rho
        w, fw = wn, fn
        if P.done(w):
            return k, k, nf, True, P.gap(w)
    return MAX_IT, MAX_IT, nf, False, P.gap(w)


def heavy_ball(P, mu, L):
    alpha = 4 / (np.sqrt(L) + np.sqrt(mu)) ** 2
    beta = ((np.sqrt(L) - np.sqrt(mu)) / (np.sqrt(L) + np.sqrt(mu))) ** 2
    w, v = P.w0.copy(), np.zeros_like(P.w0)
    for k in range(1, MAX_IT + 1):
        v = beta * v - alpha * P.grad(w)
        w = w + v
        if not np.all(np.isfinite(w)):
            return k, k, 0, False, float("inf")
        if P.done(w):
            return k, k, k, True, P.gap(w)
    return MAX_IT, MAX_IT, MAX_IT, False, P.gap(w)


def nesterov(P, mu, L):
    # constant-step scheme for mu-strongly convex, L-smooth f (Nesterov 2004, 2.2.19)
    q = np.sqrt(mu / L)
    beta = (1 - q) / (1 + q)
    x = y = P.w0.copy()
    for k in range(1, MAX_IT + 1):
        xn = y - P.grad(y) / L
        y = xn + beta * (xn - x)
        x = xn
        if P.done(x):
            return k, k, k, True, P.gap(x)
    return MAX_IT, MAX_IT, MAX_IT, False, P.gap(x)


def newton(P):
    w, nf = P.w0.copy(), 0
    for k in range(1, 200):
        g = P.grad(w)
        p = np.linalg.solve(P.hess(w), -g)
        t, fw = 1.0, P.f(w)
        while True:
            nf += 1
            if P.f(w + t * p) <= fw + 1e-4 * t * (g @ p) or t < 1e-12:
                break
            t *= 0.5
        w = w + t * p
        if P.done(w):
            return k, k, nf, True, P.gap(w)
    return k, k, nf, False, P.gap(w)


def cg(P):
    # linear conjugate gradient on H w = b (Nocedal and Wright, Alg. 5.2)
    w = P.w0.copy()
    r = P.H @ w - P.b
    p = -r
    for k in range(1, MAX_IT + 1):
        Hp = P.H @ p
        a = (r @ r) / (p @ Hp)
        w = w + a * p
        rn = r + a * Hp
        if P.done(w):
            return k, k, 0, True, P.gap(w)
        p = -rn + (rn @ rn) / (r @ r) * p
        r = rn
    return MAX_IT, MAX_IT, 0, False, P.gap(w)


def scipy_method(P, method):
    # Count calls so that evaluations, like iterations, stop at the tolerance:
    # the callback raises StopIteration (SciPy >= 1.11) once it is met.
    state = {"it": 0, "hit": None, "nf": 0, "ng": 0, "x": P.w0}

    def f(w):
        state["nf"] += 1
        return P.f(w)

    def g(w):
        state["ng"] += 1
        return P.grad(w)

    def cb(intermediate_result):
        state["it"] += 1
        state["x"] = intermediate_result.x
        if P.done(intermediate_result.x):
            state["hit"] = state["it"]
            raise StopIteration

    opts = {"maxiter": 20_000}
    if method == "L-BFGS-B":
        opts.update(maxcor=10, ftol=0, gtol=1e-14)
    else:
        opts.update(gtol=1e-14)
    minimize(f, P.w0, jac=g, method=method, callback=cb, options=opts)
    hit = state["hit"]
    return state["it"], state["ng"], state["nf"], hit is not None, P.gap(state["x"])


def stochastic(P, method, seed, epochs, B=32, alpha=None):
    rng = np.random.default_rng(seed)
    w = P.w0.copy()
    m = np.zeros_like(w); v = np.zeros_like(w)
    b1, b2, eps = 0.9, 0.999, 1e-8
    t, gaps, first = 0, [], None
    for ep in range(1, epochs + 1):
        perm = rng.permutation(P.n)
        for i in range(0, P.n, B):
            idx = perm[i:i + B]
            g = P.grad(w, idx)
            t += 1
            if method == "sgd":
                w = w - alpha * g
            elif method == "sgd_decay":  # alpha_t = alpha / (1 + epoch/10): sum diverges, sum of squares converges
                w = w - alpha / (1 + (ep - 1) / 10) * g
            else:
                m = b1 * m + (1 - b1) * g
                v = b2 * v + (1 - b2) * g * g
                w = w - alpha * (m / (1 - b1 ** t)) / (np.sqrt(v / (1 - b2 ** t)) + eps)
        gp = P.gap(w)
        gaps.append(gp)
        if first is None and gp <= 1e-3:
            first = ep
    return gaps, first


def timed(fn, reps):
    out, ts = None, []
    for _ in range(reps):
        t0 = time.perf_counter(); out = fn(); ts.append(time.perf_counter() - t0)
    return out, ts


def tail_rate(P, alpha, k):
    """Measured per-iteration contraction of f - f* for GD over iterations k/2..k,
    where k is the number of iterations GD needed (or MAX_IT)."""
    w = P.w0.copy(); g = []
    for i in range(k):
        w = w - alpha * P.grad(w); g.append(P.gap(w))
    a, b = g[k // 2 - 1], g[k - 1]
    return (b / a) ** (1 / (k - k // 2)) if a > 0 and b > 0 else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--reps", type=int, default=5)
    ap.add_argument("--seeds", type=int, default=5)
    ap.add_argument("--epochs", type=int, default=200)
    ap.add_argument("--out", default="results.json")
    a = ap.parse_args()

    bc = load_breast_cancer(); db = load_diabetes(scaled=False)
    probs = {
        "lsq/raw": LSQ(with_intercept(db.data), db.target),
        "lsq/std": LSQ(with_intercept(standardize(db.data)), db.target),
        "logreg/raw": LogReg(with_intercept(bc.data), bc.target.astype(float)),
        "logreg/std": LogReg(with_intercept(standardize(bc.data)), bc.target.astype(float)),
    }
    res = {"env": {"python": platform.python_version(), "numpy": np.__version__,
                   "scipy": scipy.__version__, "sklearn": sklearn.__version__,
                   "machine": platform.machine(), "max_it": MAX_IT}, "problems": {}}
    for name, P in probs.items():
        info = {"L": P.L, "mu": P.mu, "kappa": P.L / P.mu}
        if isinstance(P, LogReg):
            info.update(mu_loc=P.mu_loc, L_loc=P.L_loc, kappa_loc=P.L_loc / P.mu_loc,
                        kappa_gd=P.L / P.mu_loc, fstar=P.fstar)
            mu_t, L_t = P.mu_loc, P.L_loc
        else:
            mu_t, L_t = P.mu, P.L
        if isinstance(P, LogReg):
            # step 1/L: global bound (1 - lam/L) on f - f* (Boyd and Vandenberghe 9.3),
            # and the local rate (1 - mu_loc/L)^2 from the Hessian at the optimum
            info["bound_rate_gd"] = 1 - P.mu / P.L
            info["predicted_rate_gd"] = (1 - P.mu_loc / P.L) ** 2
        else:
            # step 2/(mu+L) on a quadratic: f - f* shrinks by ((k-1)/(k+1))^2 per step
            k = info["kappa"]
            info["predicted_rate_gd"] = ((k - 1) / (k + 1)) ** 2
        alpha_gd = 2 / (P.mu + P.L) if not isinstance(P, LogReg) else 1 / P.L
        runs = {
            "gd": lambda: gd(P, alpha_gd),
            "armijo": lambda: armijo(P),
            "heavy_ball": lambda: heavy_ball(P, mu_t, L_t),
            "nesterov": lambda: nesterov(P, mu_t, P.L),
            "newton": lambda: newton(P),
            "bfgs": lambda: scipy_method(P, "BFGS"),
            "lbfgs": lambda: scipy_method(P, "L-BFGS-B"),
        }
        if isinstance(P, LSQ):
            runs["cg"] = lambda: cg(P)
        out = {}
        for m, fn in runs.items():
            reps = a.reps if m not in ("gd", "heavy_ball", "nesterov", "armijo") or name.endswith("std") else 1
            (it, ng, nf, ok, gap), ts = timed(fn, reps)
            out[m] = {"iters": it, "grad_evals": ng, "f_evals": nf, "reached": bool(ok),
                      "final_gap": gap, "time_s": ts}
            print(name, m, it, ok, f"{gap:.2e}", f"{np.median(ts)*1e3:.2f} ms", flush=True)
        info["measured_rate_gd"] = tail_rate(P, alpha_gd, out["gd"]["iters"])
        if isinstance(P, LogReg) or name == "lsq/std":
            sgds = [("sgd", 1 / P.L), ("sgd_quarter", 1 / (4 * P.L)), ("sgd_sixteenth", 1 / (16 * P.L)),
                    ("sgd_decay", 1 / P.L)]
            adams = [("adam", 1e-3), ("adam_lr1e-2", 1e-2)] if isinstance(P, LogReg) else []
            epochs = a.epochs if isinstance(P, LogReg) else 2 * a.epochs
            for m, al in sgds + adams:
                rows = []
                for s in range(a.seeds):
                    kind = "adam" if m.startswith("adam") else ("sgd_decay" if m == "sgd_decay" else "sgd")
                    gaps, first = stochastic(P, kind, s, epochs, alpha=al)
                    rows.append({"seed": s, "epochs_to_1e-3": first,
                                 "epochs_to_1e-2": next((i + 1 for i, g in enumerate(gaps) if g <= 1e-2), None),
                                 "gap_ep10": gaps[9], "gap_ep50": gaps[49], "gap_end": gaps[-1],
                                 "gap_tail_mean": float(np.mean(gaps[-50:]))})
                out[m] = {"alpha": al, "epochs": epochs, "batch": 32, "seeds": rows}
                print(name, m, [r["epochs_to_1e-3"] for r in rows],
                      [f"{r['gap_end']:.1e}" for r in rows], flush=True)
        info["methods"] = out
        res["problems"][name] = info
        print(name, {k: v for k, v in info.items() if k != "methods"}, flush=True)
    with open(a.out, "w") as fh:
        json.dump(res, fh, indent=1, default=float)


if __name__ == "__main__":
    main()
