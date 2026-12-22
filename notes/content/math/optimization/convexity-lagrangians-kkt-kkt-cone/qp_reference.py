"""Reference optima for the KktCone figure's tests.

Solves min 1/2 (x - c)^T Q (x - c) subject to a_i^T x <= b_i (two
constraints) by enumerating active sets: for each subset S of the
constraints, solve the equality-constrained KKT system with numpy and keep
the solution that is primal feasible with nonnegative multipliers. This is
independent of the figure's own solver (Hildreth's dual coordinate ascent).

Run:  python3 qp_reference.py ../../../quartz-site/plugins/mdx/test/kkt-cone.fixture.json
"""
import itertools
import json
import sys

import numpy as np


def solve(Q, c, A, b):
    best = None
    for k in range(len(b) + 1):
        for S in itertools.combinations(range(len(b)), k):
            S = list(S)
            n = 2 + len(S)
            K = np.zeros((n, n))
            K[:2, :2] = Q
            rhs = np.zeros(n)
            rhs[:2] = Q @ c
            for j, i in enumerate(S):
                K[:2, 2 + j] = A[i]
                K[2 + j, :2] = A[i]
                rhs[2 + j] = b[i]
            try:
                sol = np.linalg.solve(K, rhs)
            except np.linalg.LinAlgError:
                continue
            x = sol[:2]
            lam = np.zeros(len(b))
            lam[S] = sol[2:]
            if np.all(A @ x - b <= 1e-9) and np.all(lam >= -1e-12):
                f = 0.5 * (x - c) @ Q @ (x - c)
                if best is None or f < best[2] - 1e-12:
                    best = (x, lam, f)
    return best


rng = np.random.default_rng(11)
cases = []
# The figure's default problem and the three placements of its centre that
# the note describes (corner, edge, interior).
Q0 = np.array([[1.6, 0.5], [0.5, 1.0]])
A0 = np.array([[1.0, 2.0], [2.0, -1.0]])
b0 = np.array([4.0, 3.0])
for c in [(3.2, 2.5), (1.0, 3.0), (3.5, 0.0), (1.0, 0.5)]:
    cases.append((Q0, np.array(c), A0, b0))
while len(cases) < 44:
    M = rng.normal(size=(2, 2))
    Q = M @ M.T + 0.3 * np.eye(2)
    A = rng.normal(size=(2, 2))
    # Skip nearly parallel constraints, whose wedge-shaped feasible sets put
    # the optimum far away with huge multipliers; the figure has none.
    sin = abs(np.linalg.det(A)) / (np.linalg.norm(A[0]) * np.linalg.norm(A[1]))
    if sin < 0.3:
        continue
    b = rng.normal(size=2)
    c = rng.normal(size=2) * 2
    cases.append((Q, c, A, b))

out = []
for Q, c, A, b in cases:
    x, lam, f = solve(Q, c, A, b)
    out.append(dict(q=[Q[0, 0], Q[0, 1], Q[1, 1]], c=c.tolist(),
                    cons=[dict(a=A[i].tolist(), b=float(b[i])) for i in range(2)],
                    x=x.tolist(), lam=lam.tolist(), f=float(f)))
json.dump(out, open(sys.argv[1], "w"))
print("wrote", sys.argv[1], len(out), "problems")
