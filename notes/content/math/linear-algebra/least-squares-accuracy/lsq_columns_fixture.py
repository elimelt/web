"""Fixture for the LsqColumns figure's tests: random 3 x 2 least-squares
problems stored as doubles, with the exact solution of the stored problem
computed in rational arithmetic (fractions.Fraction, which represents every
double exactly) by solving the normal equations A^T A x = A^T b exactly.

Run:  python3 lsq_columns_fixture.py ../../../../quartz-site/plugins/mdx/test/lsq-columns.fixture.json
"""
import json
import sys
from fractions import Fraction

import numpy as np

rng = np.random.default_rng(42)
out = []
for logk in [0, 2, 4, 6, 8, 10, 12, 14]:
    for tan in [0.0, 1.0]:
        U, _ = np.linalg.qr(rng.normal(size=(3, 3)))
        V, _ = np.linalg.qr(rng.normal(size=(2, 2)))
        A = U[:, :2] @ np.diag([1.0, 10.0 ** -logk]) @ V.T
        x = rng.normal(size=2)
        b = A @ x + tan * np.linalg.norm(A @ x) * U[:, 2]
        F = [[Fraction(v) for v in row] for row in A.tolist()]
        Fb = [Fraction(v) for v in b.tolist()]
        g11 = sum(r[0] * r[0] for r in F)
        g12 = sum(r[0] * r[1] for r in F)
        g22 = sum(r[1] * r[1] for r in F)
        d1 = sum(r[0] * bb for r, bb in zip(F, Fb))
        d2 = sum(r[1] * bb for r, bb in zip(F, Fb))
        det = g11 * g22 - g12 * g12
        x1 = (g22 * d1 - g12 * d2) / det
        x2 = (g11 * d2 - g12 * d1) / det
        out.append(dict(logk=logk, tan=tan, a=A.ravel().tolist(), b=b.tolist(),
                        exact=[f"{x1.numerator}/{x1.denominator}", f"{x2.numerator}/{x2.denominator}"],
                        lstsq=np.linalg.lstsq(A, b, rcond=None)[0].tolist()))
json.dump(out, open(sys.argv[1], "w"))
print("wrote", sys.argv[1], len(out), "problems")
