"""Checks behind the numbers of "Eigenvalues, Eigenvectors, and Diagonalization".

    python3 checks.py            # a few seconds, NumPy only
"""

import os
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

import subprocess
import sys
from decimal import Decimal, getcontext
from fractions import Fraction
from math import log, sqrt
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from power_iteration import power_iteration

getcontext().prec = 120
ROOT5 = Decimal(5).sqrt()
PHI, PSI = (1 + ROOT5) / 2, (1 - ROOT5) / 2


def run(b, n):
    s = [Fraction(1), Fraction(b)]
    while len(s) <= n:
        s.append(s[-1] + s[-2])
    return s


def smallest(s):
    return min(range(len(s)), key=lambda k: abs(s[k]))


# --- the run in doubles -------------------------------------------------------
b0 = (1 - sqrt(5)) / 2
s = [1.0, b0]
while len(s) <= 100:
    s.append(s[-1] + s[-2])
exact = run(b0, 100)
bad = next(k for k in range(101) if Fraction(s[k]) != exact[k])
assert bad == 86 and all((x * 2**53).denominator == 1 for x in exact)
assert max(map(abs, s[2:80])) < 1 < abs(s[80])
assert smallest(s) == smallest(exact) == 40
off = Decimal(b0) - PSI
c = off / ROOT5
d = 1 - c
print(f"stored start off by {off:.2e}, growing piece {c:.2e}")
print(f"step 40: {c * PHI**40:.2e} + {d * PSI**40:.2e} = {s[40]:.2e}; step 100: {s[100]:.0f}")
print(f"wanted at step 100: {PSI**100:.2e}")
x = 1.0
for _ in range(100):
    x *= b0
print(f"by multiplying instead: relative error {abs(Decimal(x) / PSI**100 - 1):.1e}")

# --- digits against steps -----------------------------------------------------
print(f"steps per digit: {log(10) / (2 * log((1 + sqrt(5)) / 2)):.2f}")
turns = [smallest(run(Fraction(round(PSI, n)), 40 + 5 * n)) for n in range(1, 61)]
print("smallest at step, 1 to 60 digits:", turns)
print("first to reach 100:", 1 + next(i for i, t in enumerate(turns) if t >= 100), "digits")
for text in ("-0.6", "-0.62", "-0.618034", "-0.6180339887498949"):
    r = run(text, 200)
    print(f"  {text}: step {smallest(r)}, size {float(abs(r[smallest(r)])):.2g}")

# --- matrices -----------------------------------------------------------------
A = np.array([[3, 1], [1, 3]], object)
x = np.array([1, 0], object)
for _ in range(10):
    x = A @ x
assert list(x) == [(4**10 + 2**10) // 2, (4**10 - 2**10) // 2] == [524800, 523776]

B = np.array([[0.9, 20], [0, 0.5]])
x, size = np.array([0.0, 1.0]), [1.0]
for k in range(1, 61):
    x = B @ x
    size.append(float(np.linalg.norm(x)))
    pieces = 0.9**k * np.array([50, 0]) + 0.5**k * np.array([-50, 1])
    assert np.allclose(x, pieces)
print("0.9 and 0.5: sizes", {k: round(size[k], 2) for k in (0, 1, 2, 3, 5, 10, 20, 37, 38)},
      "largest at", int(np.argmax(size)), "angle %.2f" % np.degrees(np.arctan2(1, 50)))
assert np.array_equal(np.linalg.matrix_power([[1, 1], [0, 1]], 50), [[1, 50], [0, 1]])
for e in (1e-1, 1e-3):  # the split of (0,1) as the second direction closes in
    P = np.array([[1, 1], [0, e]])
    assert np.allclose(np.linalg.solve(P, [0, 1]), [-1 / e, 1 / e])
    assert np.allclose(np.array([[1, 1], [0, 1 + e]]) @ P[:, 1], (1 + e) * P[:, 1])

J = np.array([[0.9, 1], [0, 0.9]])  # powers with a missing direction
assert all(np.allclose(np.linalg.matrix_power(J, k), [[0.9**k, k * 0.9 ** (k - 1)], [0, 0.9**k]]) for k in range(1, 99))

# --- eigenvalues as roots of the polynomial -------------------------------------
n, true, root_miss, eig_miss = 30, np.arange(1, 31), [], []
for seed in range(10):
    Q, _ = np.linalg.qr(np.random.default_rng(seed).normal(size=(n, n)))
    M = (Q * true) @ Q.T
    M = (M + M.T) / 2
    miss = lambda found: max(np.abs(found - t).min() for t in true)
    root_miss.append(miss(np.roots(np.poly(M))))
    eig_miss.append(miss(np.linalg.eigvals(M)))
print(f"eigenvalues 1 to 30: eigvals misses by {max(eig_miss):.0e} at most, roots by {min(root_miss):.1f} to {max(root_miss):.1f}")

# --- power iteration ----------------------------------------------------------
g = np.random.default_rng(3)
Q, _ = np.linalg.qr(g.normal(size=(200, 200)))
M = (Q * np.r_[1, 0.9, g.uniform(-0.9, 0.9, 198)]) @ Q.T
w, V = np.linalg.eigh(M)
v, lam = power_iteration(M, 250)
assert abs(abs(v @ V[:, -1]) - 1) < 1e-12 and abs(lam - w[-1]) < 1e-12


def steps(r, seed, n=200, tol=1e-8):
    """Steps until the angle to the top eigenvector is below tol, in eigenvector coordinates."""
    g = np.random.default_rng(seed)
    lam = np.r_[1, r, g.uniform(-r, r, n - 2)]
    x, k = g.normal(size=n), 0
    while np.linalg.norm(x[1:]) > tol * np.linalg.norm(x):
        x = lam * x
        x /= np.linalg.norm(x)
        k += 1
    return k


for r in (0.5, 0.9, 0.99):
    t = [steps(r, seed) for seed in range(10)]
    print(f"ratio {r}: median {np.median(t):g} steps ({min(t)} to {max(t)}), ln(1e8)/(1-r) = {log(1e8) / (1 - r):.0f}")

# --- PageRank -------------------------------------------------------------------
second = []
for seed in range(20):
    g = np.random.default_rng(seed)
    links = (g.random((40, 40)) < g.choice([0.03, 0.1, 0.3])).astype(float)
    out = links.sum(axis=0)
    step = np.where(out > 0, links / np.maximum(out, 1), 1 / 40)  # no links: jump
    size = np.sort(np.abs(np.linalg.eigvals(0.85 * step + 0.15 / 40)))
    assert abs(size[-1] - 1) < 1e-12
    second.append(size[-2])
assert max(second) < 0.85 + 1e-12
print(f"PageRank on 20 random graphs: ratio {min(second):.2f} to {max(second):.4f}")

# --- the printed programs -----------------------------------------------------
for name in ("the_run.py", "in_numpy.py"):
    print(f"--- {name}, NumPy {np.__version__}")
    print(subprocess.run([sys.executable, HERE / name], capture_output=True, text=True, check=True).stdout, end="")
