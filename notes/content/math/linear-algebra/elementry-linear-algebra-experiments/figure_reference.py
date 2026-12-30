"""Reference data for the tests of the lost matrix figure.

Writes random integer matrices (2x3 to 4x6), and five small systems, with
their reduced row echelon form and pivot columns from sympy's Matrix.rref().
The recorded output, made with sympy 1.14.0, is rref.fixture.json beside the
figure's model.

Usage: python3 figure_reference.py OUT.json
"""

import json
import random
import sys
from fractions import Fraction

import sympy

NAMED = {
    "unique": [["2", "1", "-1", "8"], ["-3", "-1", "2", "-11"], ["-2", "1", "2", "-3"]],
    "free": [["1", "2", "-1", "3"], ["2", "4", "1", "9"], ["1", "2", "2", "6"]],
    "inconsistent": [["1", "2", "-1", "3"], ["2", "4", "1", "9"], ["1", "2", "2", "7"]],
    "zero-pivot": [["0", "1", "-1", "1"], ["2", "1", "1", "5"], ["1", "-1", "3", "2"]],
    "small-pivot": [["0.001", "1", "1", "2"], ["1", "1", "1", "3"], ["1", "2", "-1", "2"]],
}


def frac_str(x):
    x = Fraction(x)
    return str(x.numerator) if x.denominator == 1 else f"{x.numerator}/{x.denominator}"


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
    cases = [{"name": name, **rref_case(rows)} for name, rows in NAMED.items()]
    for t in range(150):
        m = rnd.randint(2, 4)
        n = rnd.randint(m - 1, m + 1) + 1
        A = [[rnd.randint(-6, 6) for _ in range(n)] for _ in range(m)]
        # some low-rank cases: make a row a combination of others
        if t % 3 == 0 and m >= 2:
            a, b = rnd.randint(-2, 2), rnd.randint(-2, 2)
            A[-1] = [a * x + b * y for x, y in zip(A[0], A[1])]
            if t % 2 == 0:
                A[-1][-1] += 1
        if t % 5 == 0:
            for i in range(m):
                A[i][0] = 0 if i < m - 1 else A[i][0]
        cases.append({"name": f"random-{t}", **rref_case(A)})
    with open(sys.argv[1], "w") as f:
        json.dump({"sympy": sympy.__version__, "rref": cases}, f, separators=(",", ":"))


if __name__ == "__main__":
    main()
