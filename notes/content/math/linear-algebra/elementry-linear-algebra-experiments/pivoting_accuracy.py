"""Accuracy of Gaussian elimination in float64 with no pivoting, partial
pivoting and complete pivoting.

For each matrix the script solves Ax = b by elimination followed by back
substitution and records

  * the growth factor rho = max_{i,j,k} |a_ij^(k)| / max_{i,j} |a_ij|, and
    max_{i,j,k} |a_ij^(k)| itself ("max_entry"; for the N(0, 1) matrices this is
    the growth factor normalized by the entries' standard deviation, as in
    Trefethen and Schreiber 1990),
  * the normwise backward error  ||b - A x||_inf / (||A||_inf ||x||_inf + ||b||_inf),
    with the residual computed exactly (fma products summed by math.fsum),
  * where an exact reference is available, the forward error
    ||x - x*||_inf / ||x*||_inf against the solution of the stored (rounded)
    system computed in rational arithmetic.

Families:
  gauss      random N(0, 1) matrices, n in --sizes, --seeds seeds each;
             LAPACK dgesv (scipy.linalg.solve) is solved alongside
  hilbert    H_ij = 1/(i + j - 1) rounded to float64, x = ones, n = 4..14
  wilkinson  1 on the diagonal, -1 below it, 1 in the last column
             (growth 2^(n-1) under partial pivoting)
  tiny       [[eps, 1], [1, 1]] x = [1, 2] for eps = 1e-20

Usage: python3 pivoting_accuracy.py --out pivoting.json
"""

import argparse
import json
import math
import platform
from fractions import Fraction

import numpy as np
import scipy
import scipy.linalg


def eliminate(A, b, pivot):
    """Gaussian elimination and back substitution. Returns (x, growth, max entry)."""
    A = np.array(A, dtype=np.float64)
    b = np.array(b, dtype=np.float64)
    n = A.shape[0]
    cols = np.arange(n)
    amax = np.abs(A).max()
    gmax = amax
    for k in range(n - 1):
        if pivot == "partial":
            p = k + int(np.argmax(np.abs(A[k:, k])))
            if p != k:
                A[[k, p]] = A[[p, k]]
                b[[k, p]] = b[[p, k]]
        elif pivot == "complete":
            sub = np.abs(A[k:, k:])
            i, j = np.unravel_index(int(np.argmax(sub)), sub.shape)
            p, q = k + int(i), k + int(j)
            if p != k:
                A[[k, p]] = A[[p, k]]
                b[[k, p]] = b[[p, k]]
            if q != k:
                A[:, [k, q]] = A[:, [q, k]]
                cols[[k, q]] = cols[[q, k]]
        piv = A[k, k]
        if piv == 0.0:
            return None, math.inf, math.inf
        m = A[k + 1:, k] / piv
        A[k + 1:, k + 1:] -= np.outer(m, A[k, k + 1:])
        b[k + 1:] -= m * b[k]
        A[k + 1:, k] = 0.0
        if k + 1 < n:
            gmax = max(gmax, float(np.abs(A[k + 1:, k + 1:]).max()))
    y = np.zeros(n)
    for i in range(n - 1, -1, -1):
        y[i] = (b[i] - A[i, i + 1:] @ y[i + 1:]) / A[i, i]
    x = np.empty(n)
    x[cols] = y
    return x, gmax / amax, gmax


def residual_exact(A, x, b):
    """b - A x, each component correctly rounded (exact products via fma)."""
    out = np.empty(len(b))
    for i in range(len(b)):
        terms = [float(b[i])]
        for a, v in zip(A[i].tolist(), x.tolist()):
            p = a * v
            terms.append(-p)
            terms.append(-math.fma(a, v, -p))
        out[i] = math.fsum(terms)
    return out


def backward_error(A, x, b):
    r = residual_exact(A, x, b)
    nA = np.abs(A).sum(axis=1).max()
    return float(np.abs(r).max() / (nA * np.abs(x).max() + np.abs(b).max()))


def exact_solve(A, b):
    """Solves the stored float system exactly; returns list of Fractions."""
    n = len(b)
    M = [[Fraction(float(v)) for v in row] + [Fraction(float(b[i]))] for i, row in enumerate(A)]
    for k in range(n):
        p = next(i for i in range(k, n) if M[i][k] != 0)
        M[k], M[p] = M[p], M[k]
        for i in range(k + 1, n):
            if M[i][k]:
                f = M[i][k] / M[k][k]
                M[i] = [a - f * c for a, c in zip(M[i], M[k])]
    x = [Fraction(0)] * n
    for i in range(n - 1, -1, -1):
        s = M[i][n] - sum(M[i][j] * x[j] for j in range(i + 1, n))
        x[i] = s / M[i][i]
    return x


def exact_inverse_norm(A):
    """||A^{-1}||_inf of the stored float matrix, in exact arithmetic."""
    n = A.shape[0]
    M = [[Fraction(float(v)) for v in row] + [Fraction(int(i == j)) for j in range(n)] for i, row in enumerate(A)]
    for k in range(n):
        p = next(i for i in range(k, n) if M[i][k] != 0)
        M[k], M[p] = M[p], M[k]
        piv = M[k][k]
        M[k] = [v / piv for v in M[k]]
        for i in range(n):
            if i != k and M[i][k]:
                f = M[i][k]
                M[i] = [a - f * c for a, c in zip(M[i], M[k])]
    return float(max(sum(abs(v) for v in row[n:]) for row in M))


def forward_error(x, xs):
    num = max(abs(Fraction(float(a)) - e) for a, e in zip(x, xs))
    den = max(abs(e) for e in xs)
    return float(num / den)


def record(A, b, x, g, gm, xs=None):
    if x is None:
        return {"breakdown": True}
    out = {"growth": g, "max_entry": gm, "backward": backward_error(A, x, b)}
    if xs is not None:
        out["forward"] = forward_error(x, xs)
    return out


def run_gauss(sizes, seeds):
    rows = []
    for n in sizes:
        for s in range(seeds):
            rng = np.random.default_rng(1000 * n + s)
            A = rng.standard_normal((n, n))
            b = A @ rng.standard_normal(n)
            row = {"n": n, "seed": s}
            for piv in ("none", "partial", "complete"):
                x, g, gm = eliminate(A, b, piv)
                row[piv] = record(A, b, x, g, gm)
            xl = scipy.linalg.solve(A, b)
            row["lapack"] = {"backward": backward_error(A, xl, b)}
            rows.append(row)
        print("gauss", n, flush=True)
    return rows


def run_hilbert():
    rows = []
    for n in range(4, 15):
        H = np.array([[1.0 / (i + j + 1) for j in range(n)] for i in range(n)])
        # b = fl(H_exact @ ones): the row sums of the exact Hilbert matrix, rounded.
        b = np.array([float(sum(Fraction(1, i + j + 1) for j in range(n))) for i in range(n)])
        xs = exact_solve(H, b)
        kappa = float(np.abs(H).sum(axis=1).max()) * exact_inverse_norm(H)
        row = {"n": n, "kappa_inf": kappa}
        for piv in ("none", "partial", "complete"):
            x, g, gm = eliminate(H, b, piv)
            row[piv] = record(H, b, x, g, gm, xs)
        xl = scipy.linalg.solve(H, b)
        row["lapack"] = {"backward": backward_error(H, xl, b), "forward": forward_error(xl, xs)}
        rows.append(row)
        print("hilbert", n, flush=True)
    return rows


def wilkinson(n):
    A = np.eye(n) - np.tril(np.ones((n, n)), -1)
    A[:, -1] = 1.0
    return A


def run_wilkinson(sizes):
    rows = []
    for n in sizes:
        A = wilkinson(n)
        rng = np.random.default_rng(n)
        b = A @ rng.standard_normal(n)
        xs = exact_solve(A, b)
        row = {"n": n}
        for piv in ("none", "partial", "complete"):
            x, g, gm = eliminate(A, b, piv)
            row[piv] = record(A, b, x, g, gm, xs)
        xl = scipy.linalg.solve(A, b)
        row["lapack"] = {"backward": backward_error(A, xl, b), "forward": forward_error(xl, xs)}
        rows.append(row)
        print("wilkinson", n, flush=True)
    return rows


def run_tiny():
    A = np.array([[1e-20, 1.0], [1.0, 1.0]])
    b = np.array([1.0, 2.0])
    xs = exact_solve(A, b)
    row = {"exact": [str(v) for v in xs], "exact_float": [float(v) for v in xs]}
    for piv in ("none", "partial"):
        x, g, gm = eliminate(A, b, piv)
        row[piv] = record(A, b, x, g, gm, xs)
        row[piv]["x"] = x.tolist()
    return row


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sizes", type=int, nargs="+", default=[25, 50, 100, 200, 400])
    ap.add_argument("--seeds", type=int, default=30)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    res = {
        "env": {
            "python": platform.python_version(),
            "numpy": np.__version__,
            "scipy": scipy.__version__,
            "machine": platform.processor() or platform.machine(),
        },
        "tiny": run_tiny(),
        "hilbert": run_hilbert(),
        "wilkinson": run_wilkinson([10, 20, 30, 40, 50, 55, 60]),
        "gauss": run_gauss(args.sizes, args.seeds),
    }
    with open(args.out, "w") as f:
        json.dump(res, f, indent=1)


if __name__ == "__main__":
    main()
