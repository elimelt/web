"""Checks fit.py and every number the note takes from small examples.

Run:  python3 check_fit.py            asserts, then prints the numbers
      python3 check_fit.py --moves    prints the moves, exact, that the
                                      figures' tests compare with (moves.json)
"""
import json, math, sys
from fractions import Fraction as F

import numpy as np
import scipy.linalg as sl

from fit import fit

T, B = [0, 1, 2], [6, 0, 0]


def moves(p, count, t=T, b=B):
    """Best height, then best slope, in turn, for h + s (t - p). Exact."""
    u = [F(x) - F(p) for x in t]
    h = s = F(0)
    out = [(h, s, sum(F(y) ** 2 for y in b))]
    for i in range(count):
        if i % 2 == 0:
            h = sum(y - s * x for x, y in zip(u, b)) / len(b)
        else:
            s = sum(x * (y - h) for x, y in zip(u, b)) / sum(x * x for x in u)
        out.append((h, s, sum((y - h - s * x) ** 2 for x, y in zip(u, b))))
    return out


def cos2(p, t=T):
    u = [F(x) - F(p) for x in t]
    return sum(u) ** 2 / (len(t) * sum(x * x for x in u))


def moves_to_one_percent(p):
    m = moves(p, 400)
    return next(i for i, (_, s, _) in enumerate(m) if abs(s + 3) <= F(3, 100))


if "--moves" in sys.argv:
    ps = [F(k, 4) for k in range(-4, 13)]
    print(json.dumps({str(float(p)): dict(
        cos2=float(cos2(p)), needed=moves_to_one_percent(p),
        moves=[[float(v) for v in m] for m in moves(p, 10)]) for p in ps}))
    sys.exit()

# The best line, and the leftover of the two moves in the drawing of the plane.
A, b = np.column_stack([np.ones(3), T]), np.array(B, float)
x, r = fit(A, b)
assert np.allclose(x, [5, -3]) and np.allclose(r, [1, -2, 1])
assert moves(0, 2)[2] == (2, F(-6, 5), F(84, 5))  # 16.8 = 6 + 10.8
assert sum(v * v for v in (5 - 2, 2 - F(4, 5), -1 + F(2, 5))) == F(54, 5)

# Each move leaves cos^2 of what the best line would still gain; a round leaves
# cos^2 of the slope's error.
for p in (0, F(1, 2), 1, 3, 5, -2):
    m, c = moves(p, 8), cos2(p)
    for i in range(1, 8):
        assert m[i + 1][2] - 6 == c * (m[i][2] - 6)
    for i in range(0, 7, 2):
        assert m[i + 2][1] + 3 == c * (m[i][1] + 3)

# fit against lstsq on random problems, then on badly conditioned ones.
rng = np.random.default_rng(0)
for _ in range(300):
    n = rng.integers(1, 7)
    A, b = rng.normal(size=(n + rng.integers(0, 9), n)), None
    b = rng.normal(size=len(A))
    x, r = fit(A, b)
    want = np.linalg.lstsq(A, b, rcond=None)[0]
    assert np.allclose(x, want, rtol=1e-6) and np.allclose(r, b - A @ x)


def exact(A, b):
    m, n = A.shape
    Q = [[F(float(v)) for v in row] for row in A]
    y = [F(float(v)) for v in b]
    M = [[sum(Q[k][i] * Q[k][j] for k in range(m)) for j in range(n)]
         + [sum(Q[k][i] * y[k] for k in range(m))] for i in range(n)]
    for i in range(n):
        M[i] = [v / M[i][i] for v in M[i]]
        for k in range(n):
            if k != i:
                M[k] = [a - M[k][i] * c for a, c in zip(M[k], M[i])]
    return np.array([float(row[n]) for row in M])


def normal(A, b):
    return sl.cho_solve(sl.cho_factor(A.T @ A), A.T @ b)


def lstsq(A, b):
    return np.linalg.lstsq(A, b, rcond=None)[0]


print("median error, 60 x 8, 5 problems each: normal equations, lstsq, fit")
for tan in (0.0, 1.0):
    for kappa in (1e2, 1e4, 1e6, 1e8):
        E = []
        for seed in range(5):
            g = np.random.default_rng(seed)
            U = np.linalg.qr(g.normal(size=(60, 8)))[0]
            V = np.linalg.qr(g.normal(size=(8, 8)))[0]
            A = (U * np.logspace(0, -np.log10(kappa), 8)) @ V.T
            b = A @ V @ g.normal(size=8)
            z = g.normal(size=60)
            z -= U @ (U.T @ z)
            b += tan * np.linalg.norm(b) * z / np.linalg.norm(z)
            x = exact(A, b)
            row = []
            for f in (normal, lstsq, lambda A, b: fit(A, b)[0]):
                try:
                    row.append(np.linalg.norm(f(A, b) - x) / np.linalg.norm(x))
                except np.linalg.LinAlgError:
                    row.append(np.inf)
            E.append(row)
        print(f"  residual/fit {tan:g}, kappa {kappa:.0e}:",
              " ".join(f"{v:.1e}" for v in np.median(E, 0)))

# Projecting each original column (classical Gram-Schmidt) or taking parts out
# as they are found (fit): how far from perpendicular do the columns end up?
def leftovers(A, classical):
    Q = A.copy()
    for k in range(A.shape[1]):
        for j in range(k):
            q = Q[:, j]
            Q[:, k] -= q @ (A if classical else Q)[:, k] / (q @ q) * q
    Q /= np.linalg.norm(Q, axis=0)
    return abs(Q.T @ Q - np.eye(A.shape[1])).max()


g = np.random.default_rng(0)
U = np.linalg.qr(g.normal(size=(60, 8)))[0]
V = np.linalg.qr(g.normal(size=(8, 8)))[0]
A = (U * np.logspace(0, -8, 8)) @ V.T
print("largest cosine between two columns of Q, kappa 1e8:",
      "classical %.1g, as in fit %.1g" % (leftovers(A, True), leftovers(A, False)))

# Läuchli's matrix, 1e-8.
d = 1e-8
A, b = np.array([[1, 1], [d, 0], [0, d]]), np.array([2, d, d])
assert (A.T @ A == 1).all()
print("Läuchli: kappa %.2g, fit" % np.linalg.cond(A), fit(A, b)[0], "lstsq", lstsq(A, b))
try:
    normal(A, b)
    raise SystemExit("Cholesky should have failed")
except np.linalg.LinAlgError as e:
    print("  normal equations:", e)

# Calendar years.
years = [2020, 2021, 2022]
A, b = np.column_stack([np.ones(3), years]), np.array(B, float)
c = float(1 - cos2(0, years))
print("years: angle %.4f degrees, kappa %.2g, centred %.3g, at 0,1,2 %.3g" % (
    math.degrees(math.asin(math.sqrt(c))), np.linalg.cond(A),
    np.linalg.cond(A - [0, 2021]), np.linalg.cond(A - [0, 2020])))
print("  moves to 1%%: %.3g" % (2 * math.log(0.01) / math.log1p(-c)))
unit = lambda M: M / np.linalg.norm(M, axis=0)
print("  columns scaled to length 1: kappa %.0f, centred %.3g, 2/angle %.0f" % (
    np.linalg.cond(unit(A)), np.linalg.cond(unit(A - [0, 2021])),
    2 / math.asin(math.sqrt(c))))
assert abs(np.linalg.norm(A[:, 1]) / np.linalg.norm(A[:, 0]) - 2021) < 0.01
print("  fit", fit(A, b)[0], "lstsq", lstsq(A, b), "normal", normal(A, b))

# Cubic in the year: what lstsq reports.
t = np.arange(2000, 2025.0)
y = 3 + 0.5 * (t - 2012) - 0.02 * (t - 2012) ** 2
for name, u in (("raw", t), ("centred", t - 2012)):
    A = np.vander(u, 4, increasing=True)
    x, _, rank, _ = np.linalg.lstsq(A, y, rcond=None)
    print(f"cubic, {name}: kappa {np.linalg.cond(A):.1e}, rank {rank}, coefficients {x},"
          f" worst fitted value off by {abs(A @ x - y).max():.1g}")

# The same column twice: many best answers, lstsq returns the shortest.
A = np.column_stack([np.ones(3), T, T]).astype(float)
print("t twice:", np.linalg.lstsq(A, np.array(B, float), rcond=None)[0:3:2])

# fit has no check for a column that is a mix of the others. Here nothing is
# left of the third column, and it stops; with random numbers a little is left.
try:
    with np.errstate(invalid="ignore"):
        fit(A, np.array(B, float))
    raise SystemExit("fit should have failed")
except ValueError as e:
    print("  fit:", e)
g, big = np.random.default_rng(3), []
for _ in range(500):
    A = g.normal(size=(20, 3))
    A = np.column_stack([A, A[:, 0] + A[:, 1]])
    big.append(abs(fit(A, g.normal(size=20))[0]).max())
print("dependent columns: largest coefficient from fit, median %.0e, least %.0e" % (
    np.median(big), min(big)))

# Two sensors that nearly agree: the fit holds, the coefficients don't.
g = np.random.default_rng(1)
s1 = g.normal(20, 5, 200)
s2 = s1 + g.normal(0, 0.01, 200)
for seed in range(3):
    y = s1 + s2 + np.random.default_rng(10 + seed).normal(0, 1, 200)
    A = np.column_stack([np.ones(200), s1, s2])
    x = lstsq(A, y)
    print("two sensors, true 1 and 1:", x[1:].round(1), "sum %.2f," % x[1:].sum(),
          "worst fitted value off by %.2f" % abs(A @ x - s1 - s2).max())
print("  kappa, centred and scaled: %.0f" % np.linalg.cond(
    np.column_stack([np.ones(200), *((s - s.mean()) / s.std() for s in (s1, s2))])))
D = A[:, 1:] - A[:, 1:].mean(0)
print("  first coefficient varies by %.1f from one noise draw to the next" %
      math.sqrt(np.linalg.inv(D.T @ D)[0, 0]))
print("  ridge, penalty 1:", np.linalg.solve(D.T @ D + np.eye(2), D.T @ y).round(2))
