"""Reference data for the RowReduce figure's tests.

Writes notes/quartz-site/plugins/mdx/test/row-reduce.fixture.json with
  * "rref": random integer augmented matrices (2x3 to 4x6) with their reduced
    row echelon form and pivot columns from sympy's Matrix.rref();
  * "decimal": the same row reduction the figure runs (forward phase, then
    scaling and back elimination from the last pivot) carried out with
    Python's decimal module at 3 significant digits, half to even, for the
    figure's presets and for random inputs, under both pivot rules. Each case
    lists the operations and the final matrix.

Usage: python3 figure_reference.py OUT.json
"""

import json
import random
import sys
from decimal import ROUND_HALF_EVEN, Context, Decimal
from fractions import Fraction

import sympy

PRESETS = {
    "unique": [["2", "1", "-1", "8"], ["-3", "-1", "2", "-11"], ["-2", "1", "2", "-3"]],
    "free": [["1", "2", "-1", "3"], ["2", "4", "1", "9"], ["1", "2", "2", "6"]],
    "inconsistent": [["1", "2", "-1", "3"], ["2", "4", "1", "9"], ["1", "2", "2", "7"]],
    "zero-pivot": [["0", "1", "-1", "1"], ["2", "1", "1", "5"], ["1", "-1", "3", "2"]],
    "small-pivot": [["0.001", "1", "1", "2"], ["1", "1", "1", "3"], ["1", "2", "-1", "2"]],
}


def frac_str(x):
    x = Fraction(x)
    return str(x.numerator) if x.denominator == 1 else f"{x.numerator}/{x.denominator}"


def reduce_decimal(rows, rule, prec=3):
    """Row reduction in decimal arithmetic. Returns (ops, final matrix as fractions)."""
    ctx = Context(prec=prec, rounding=ROUND_HALF_EVEN)
    M = [[ctx.divide(Decimal(Fraction(v).numerator), Decimal(Fraction(v).denominator)) for v in r] for r in rows]
    m, N = len(M), len(M[0])
    ops, pivots = [], []
    r = 0
    for c in range(N):
        if r >= m:
            break
        cand = [i for i in range(r, m) if M[i][c] != 0]
        if not cand:
            continue
        p = cand[0]
        if rule == "partial":
            for i in cand:
                if abs(M[i][c]) > abs(M[p][c]):
                    p = i
        pivots.append((r, c))
        if p != r:
            M[r], M[p] = M[p], M[r]
            ops.append(["swap", r, p])
        for i in range(r + 1, m):
            if M[i][c] == 0:
                continue
            f = ctx.divide(M[i][c], M[r][c])
            M[i] = [Decimal(0) if j == c else ctx.subtract(a, ctx.multiply(f, M[r][j])) for j, a in enumerate(M[i])]
            ops.append(["add", i, r, frac_str(f)])
        r += 1
    for pr, pc in reversed(pivots):
        if M[pr][pc] != 1:
            by = M[pr][pc]
            M[pr] = [Decimal(1) if j == pc else ctx.divide(a, by) for j, a in enumerate(M[pr])]
            ops.append(["scale", pr, frac_str(by)])
        for i in range(pr):
            if M[i][pc] == 0:
                continue
            f = M[i][pc]
            M[i] = [Decimal(0) if j == pc else ctx.subtract(a, ctx.multiply(f, M[pr][j])) for j, a in enumerate(M[i])]
            ops.append(["add", i, pr, frac_str(f)])
    return ops, [[frac_str(a) for a in row] for row in M], [list(p) for p in pivots]


def rref_case(rows):
    S = sympy.Matrix([[sympy.Rational(Fraction(v).numerator, Fraction(v).denominator) for v in r] for r in rows])
    R, piv = S.rref()
    return {
        "input": [[frac_str(v) for v in r] for r in rows],
        "rref": [[str(R[i, j]) for j in range(R.cols)] for i in range(R.rows)],
        "pivots": list(piv),
    }


def main():
    rnd = random.Random(20261208)
    cases = []
    for name, rows in PRESETS.items():
        cases.append({"name": name, **rref_case(rows)})
    for t in range(150):
        m = rnd.randint(2, 4)
        n = rnd.randint(m - 1, m + 1) + 1
        # some low-rank cases: make a row a combination of others
        A = [[rnd.randint(-6, 6) for _ in range(n)] for _ in range(m)]
        if t % 3 == 0 and m >= 2:
            a, b = rnd.randint(-2, 2), rnd.randint(-2, 2)
            A[-1] = [a * x + b * y for x, y in zip(A[0], A[1])]
            if t % 2 == 0:
                A[-1][-1] += 1  # inconsistent
        if t % 5 == 0:
            for i in range(m):
                A[i][0] = 0 if i < m - 1 else A[i][0]
        cases.append({"name": f"random-{t}", **rref_case(A)})
    dec = []
    for name, rows in PRESETS.items():
        for rule in ("first", "partial"):
            ops, M, piv = reduce_decimal(rows, rule)
            dec.append({"name": name, "rule": rule, "input": [[frac_str(v) for v in r] for r in rows], "ops": ops, "final": M, "pivots": piv})
    for t in range(60):
        rows = [[str(Fraction(rnd.randint(-999, 999), rnd.choice([1, 10, 100, 1000]))) for _ in range(4)] for _ in range(3)]
        for rule in ("first", "partial"):
            ops, M, piv = reduce_decimal(rows, rule)
            dec.append({"name": f"random-{t}", "rule": rule, "input": [[frac_str(v) for v in r] for r in rows], "ops": ops, "final": M, "pivots": piv})
    with open(sys.argv[1], "w") as f:
        json.dump({"sympy": sympy.__version__, "rref": cases, "decimal": dec}, f, separators=(",", ":"))
    for d in dec[:10]:
        print(d["name"], d["rule"], d["final"])


if __name__ == "__main__":
    main()
