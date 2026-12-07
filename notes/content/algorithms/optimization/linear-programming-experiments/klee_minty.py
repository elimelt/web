"""Pivots on the Klee-Minty cube KM(d): max sum 2^(d-j) x_j subject to
2 sum_{j<i} 2^(i-j) x_j + x_i <= 5^i, x >= 0.

Textbook simplex with Dantzig's rule (largest reduced cost, ties to the
smallest index; ratio ties to the smallest basic index) in exact fractions,
against HiGHS dual and primal simplex (presolve off) and IPX.

usage: python -I klee_minty.py DMAX_EXACT DMAX_HIGHS
"""
import json, sys
from fractions import Fraction as F
import numpy as np
import highspy


def km(d):
    c = [2 ** (d - 1 - j) for j in range(d)]
    A = [[2 ** (i - j + 1) if j < i else (1 if j == i else 0) for j in range(d)] for i in range(d)]
    b = [5 ** (i + 1) for i in range(d)]
    return c, A, b


def dantzig(c, A, b):
    """Tableau simplex on max c.x, Ax <= b, x >= 0 with b >= 0; returns (pivots, z)."""
    m, n = len(A), len(c)
    T = [[F(v) for v in A[i]] + [F(int(i == k)) for k in range(m)] + [F(b[i])] for i in range(m)]
    red = [F(v) for v in c] + [F(0)] * m  # reduced costs
    z = F(0)
    basis = [n + i for i in range(m)]
    pivots = 0
    while True:
        e = max(range(n + m), key=lambda j: (red[j], -j))
        if red[e] <= 0:
            return pivots, z
        rows = [i for i in range(m) if T[i][e] > 0]
        r = min(rows, key=lambda i: (T[i][-1] / T[i][e], basis[i]))
        p = T[r][e]
        T[r] = [v / p for v in T[r]]
        for i in range(m):
            if i != r and T[i][e] != 0:
                f = T[i][e]
                T[i] = [a - f * bb for a, bb in zip(T[i], T[r])]
        f = red[e]
        red = [a - f * bb for a, bb in zip(red, T[r][:-1])]
        z += f * T[r][-1]
        basis[r] = e
        pivots += 1


def highs(c, A, b, solver, strategy=None):
    h = highspy.Highs()
    h.setOptionValue("output_flag", False)
    h.setOptionValue("threads", 1)
    h.setOptionValue("presolve", "off")
    h.setOptionValue("solver", solver)
    if strategy:
        h.setOptionValue("simplex_strategy", strategy)
    d = len(c)
    inf = highspy.kHighsInf
    h.addVars(d, np.zeros(d), np.full(d, inf))
    h.changeColsCost(d, np.arange(d), np.array(c, float))
    h.changeObjectiveSense(highspy.ObjSense.kMaximize)
    for i in range(d):
        idx = np.array([j for j in range(d) if A[i][j]], dtype=np.int32)
        h.addRow(-inf, float(b[i]), len(idx), idx, np.array([A[i][j] for j in idx], float))
    h.run()
    info = h.getInfo()
    return dict(status=h.modelStatusToString(h.getModelStatus()), obj=info.objective_function_value,
                simplex_it=info.simplex_iteration_count, ipm_it=info.ipm_iteration_count,
                crossover_it=info.crossover_iteration_count)


if __name__ == "__main__":
    dmax_exact, dmax_highs = int(sys.argv[1]), int(sys.argv[2])
    for d in range(2, max(dmax_exact, dmax_highs) + 1):
        c, A, b = km(d)
        row = dict(d=d, optimum=5 ** d)
        if d <= dmax_exact:
            piv, z = dantzig(c, A, b)
            assert z == 5 ** d
            row["dantzig_pivots"] = piv
        if d <= dmax_highs:
            row["highs_dual"] = highs(c, A, b, "simplex", 1)
            row["highs_primal"] = highs(c, A, b, "simplex", 4)
            row["highs_ipm"] = highs(c, A, b, "ipx")
        print(json.dumps(row), flush=True)
