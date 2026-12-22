"""Writes lp-geometry.fixture.json: random two-variable LPs
max <c, x> s.t. Ax <= b, x >= 0 (three rows), solved exactly with fractions
by brute force, independently of the figure's model:

- primal: every pair of the five boundary lines is intersected, feasible
  points kept, and the best objective taken; unboundedness is decided by a
  feasible point plus a ray test on a large box;
- dual: min <b, y> s.t. A^T y >= c, y >= 0 is solved by enumerating every
  basic solution of its five constraints in three variables.

    python3 lp-geometry.gen.py > lp-geometry.fixture.json
"""

import itertools
import json
import random
from fractions import Fraction as F


def solve2(r1, r2):
    (a, b, e), (c, d, f) = r1, r2
    det = a * d - b * c
    if det == 0:
        return None
    return (F(e * d - b * f, det), F(a * f - e * c, det))


def primal(A, b, c):
    rows = [(A[i][0], A[i][1], b[i]) for i in range(3)] + [(-1, 0, 0), (0, -1, 0)]
    feas = lambda x: all(r[0] * x[0] + r[1] * x[1] <= r[2] for r in rows)
    pts = set()
    for r1, r2 in itertools.combinations(rows, 2):
        x = solve2(r1, r2)
        if x is not None and feas(x):
            pts.add(x)
    if not pts:
        return {"status": "infeasible"}
    # Unbounded iff some point far out along a feasible ray does better than
    # every vertex: test the box corners of a large box intersected with the region.
    big = 10**6
    box = rows + [(1, 0, big), (0, 1, big)]
    far = set()
    for r1, r2 in itertools.combinations(box, 2):
        x = solve2(r1, r2)
        if x is not None and all(r[0] * x[0] + r[1] * x[1] <= r[2] for r in box):
            far.add(x)
    z = max(c[0] * x[0] + c[1] * x[1] for x in pts)
    zfar = max(c[0] * x[0] + c[1] * x[1] for x in far)
    if zfar > z:
        return {"status": "unbounded"}
    opt = sorted([x for x in pts if c[0] * x[0] + c[1] * x[1] == z])
    return {"status": "optimal", "z": str(z), "opt": [[str(x[0]), str(x[1])] for x in opt]}


def dual(A, b, c):
    # min b.y  s.t.  A^T y >= c,  y >= 0, written as G y >= h.
    G = [[A[0][j], A[1][j], A[2][j]] for j in range(2)] + [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
    h = [c[0], c[1], 0, 0, 0]
    best = None
    for rows in itertools.combinations(range(5), 3):
        M = [[F(v) for v in G[r]] + [F(h[r])] for r in rows]
        # Gaussian elimination
        ok = True
        for col in range(3):
            piv = next((r for r in range(col, 3) if M[r][col] != 0), None)
            if piv is None:
                ok = False
                break
            M[col], M[piv] = M[piv], M[col]
            for r in range(3):
                if r != col and M[r][col] != 0:
                    f = M[r][col] / M[col][col]
                    M[r] = [M[r][k] - f * M[col][k] for k in range(4)]
        if not ok:
            continue
        y = [M[i][3] / M[i][i] for i in range(3)]
        if all(sum(G[r][k] * y[k] for k in range(3)) >= h[r] for r in range(5)):
            v = sum(b[k] * y[k] for k in range(3))
            if best is None or v < best:
                best = v
    return None if best is None else str(best)


rng = random.Random(20261222)
cases = []
for _ in range(400):
    A = [[rng.randint(-3, 5), rng.randint(-3, 5)] for _ in range(3)]
    b = [rng.randint(-2, 16) for _ in range(3)]
    c = [rng.randint(-4, 5), rng.randint(-4, 5)]
    p = primal(A, b, c)
    d = dual(A, b, c)
    cases.append({"A": A, "b": b, "c": c, "primal": p, "dual": d})
print(json.dumps(cases))
