"""Fixture for the EigenOrbit figure's tests.

For several 2 x 2 matrices A = P D P^-1 (real eigenvalues, a complex pair as
a real rotation-scaling block, orthogonal and skewed eigenvectors), records
numpy's matrix_power(A, k) and 40 steps of power iteration with the Rayleigh
quotient, both in double precision.

Run:  python3 eigen_orbit_fixture.py ../../../../quartz-site/plugins/mdx/test/eigen-orbit.fixture.json
"""
import json
import math
import sys

import numpy as np

CASES = [
    # kind, l1, l2 (or a, b), t1 deg, t2 deg, x0 deg
    ("real", 1.0, 0.6, 30, 120, 105),
    ("real", 0.9, -0.5, 10, 60, 200),
    ("real", 1.2, 1.1, 75, 80, 0),
    ("real", 1.0, -1.0, 30, 120, 105),
    ("complex", 0.8, 0.3, 30, 120, 105),
    ("complex", 0.5, 0.9, 0, 40, 70),
]

out = []
for kind, p1, p2, t1, t2, a0 in CASES:
    t1r, t2r = math.radians(t1), math.radians(t2)
    P = np.array([[math.cos(t1r), math.cos(t2r)], [math.sin(t1r), math.sin(t2r)]])
    D = np.diag([p1, p2]) if kind == "real" else np.array([[p1, -p2], [p2, p1]])
    A = P @ D @ np.linalg.inv(P)
    powers = {k: np.linalg.matrix_power(A, k).ravel().tolist() for k in (1, 2, 5, 10, 25)}
    x = np.array([math.cos(math.radians(a0)), math.sin(math.radians(a0))])
    xs, rho = [], []
    for _ in range(41):
        xs.append(x.tolist())
        rho.append(float(x @ A @ x))
        y = A @ x
        x = y / np.linalg.norm(y)
    out.append(dict(kind=kind, p1=p1, p2=p2, t1=t1r, t2=t2r, x0=a0, a=A.ravel().tolist(),
                    powers={str(k): v for k, v in powers.items()}, xs=xs, rho=rho))
json.dump(out, open(sys.argv[1], "w"))
print("wrote", sys.argv[1], len(out), "cases")
