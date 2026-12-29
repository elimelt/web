"""Reference values for the simplex-stepper figure's tests, from HiGHS via
scipy.optimize.linprog: optimal value, point and duals of each preset, the
optimal value for every objective direction the figure's slider offers, and
the Klee-Minty optima.

usage: python3 figure_reference.py > ../../../../quartz-site/plugins/mdx/test/simplex-stepper.fixture.json
"""
import json
import math

import numpy as np
from scipy.optimize import linprog

PRESETS = {
    "production": dict(c=[3, 2], A=[[2, 1], [1, 2], [0, 1]], b=[8, 7, 3]),
    "klee-minty": dict(c=[2, 1], A=[[1, 0], [4, 1]], b=[5, 25]),
    "degenerate": dict(c=[2, 3], A=[[1, 1], [1, 3], [1, 0]], b=[4, 6, 3]),
}


def directions():
    out = [(a, b) for a in range(-3, 4) for b in range(-3, 4) if (a or b) and math.gcd(a, b) == 1]
    return sorted(out, key=lambda p: math.atan2(p[1], p[0]) % (2 * math.pi))


def solve(c, A, b):
    # linprog minimizes; the duals of a max problem are minus the marginals.
    res = linprog(-np.array(c, float), A_ub=A, b_ub=b, bounds=(0, None), method="highs")
    assert res.status == 0, res.message
    return -res.fun, res.x.tolist(), (-res.ineqlin.marginals).tolist()


def klee_minty(k):
    c = [2 ** (k - 1 - j) for j in range(k)]
    A = [[2 ** (i - j + 1) if j < i else (1 if j == i else 0) for j in range(k)] for i in range(k)]
    b = [5 ** (i + 1) for i in range(k)]
    return c, A, b


out = {"presets": {}, "directions": {}, "kleeMinty": []}
for key, p in PRESETS.items():
    v, x, y = solve(p["c"], p["A"], p["b"])
    out["presets"][key] = {"value": round(v, 12), "x": [round(t, 12) for t in x], "y": [round(t, 12) + 0.0 for t in y]}
    out["directions"][key] = [round(solve(list(d), p["A"], p["b"])[0], 12) + 0.0 for d in directions()]
for k in range(1, 10):
    out["kleeMinty"].append(round(solve(*klee_minty(k))[0], 6))
print(json.dumps(out))
