"""Checks the statements of the note with the listing it prints (rref.py).

Usage: python3 check_note.py            (exact fractions; NumPy for the last part)
"""
import random

import numpy as np

from rref import C, M, R, pivots, rref


def show(A):
    return [[str(x) for x in row] for row in A]


def product(A, B):
    return [[sum(a * b for a, b in zip(row, col)) for col in zip(*B)] for row in A]


def rank(A):
    return len(rref(A)[1])


assert show(R) == [["1", "2", "0", "3", "4"], ["0", "0", "1", "-1", "1"], ["0"] * 5]
assert pivots == [0, 2] and C == [[1, -1], [2, 1], [1, 2]]

# The system: A is the first four columns, b the last.
A, b = [row[:4] for row in M], [row[4] for row in M]
times = lambda x: [sum(a * v for a, v in zip(row, x)) for row in A]
assert times([4, 0, 1, 0]) == b
assert times([-2, 1, 0, 0]) == times([-3, 0, 1, 1]) == [0, 0, 0]
assert rank(A) == 2 and rank(M) == 2


def edit(i, j, v):
    N = [row[:] for row in M]
    N[i][j] = v
    return rref(N)


S, p = edit(1, 1, 5)
assert p == [0, 1, 2] and sum(x != y for r, s in zip(R, S) for x, y in zip(r, s)) == 8
assert [row[3] for row in S] == [3, 0, -1] and [row[4] for row in S] == [4, 0, 1]
assert show(S) == [["1", "0", "0", "3", "4"], ["0", "1", "0", "0", "0"], ["0", "0", "1", "-1", "1"]]
S, p = edit(2, 4, 7)
assert p == [0, 2, 4] and show(S)[2] == ["0", "0", "0", "0", "1"]

# Random matrices of low rank: M = CR, row rank = column rank, the same
# reduced form whatever order the rows come in, and the ranks of a product.
rng = random.Random(1)
n = 0
for _ in range(2000):
    m, k = rng.randint(1, 5), rng.randint(1, 6)
    q = rng.randint(1, min(m, k))
    X = [[rng.randint(-3, 3) for _ in range(q)] for _ in range(m)]
    Y = [[rng.randint(-3, 3) for _ in range(k)] for _ in range(q)]
    N = product(X, Y)
    S, p = rref(N)
    if not p:
        continue
    assert product([[row[c] for c in p] for row in N], S) == N
    assert rank(list(zip(*N))) == len(p) <= min(rank(X), rank(Y))
    assert rref(rng.sample(N, m))[0] == S
    # A column has a pivot exactly when it adds to the rank of those before it.
    assert p == [c for c in range(k) if rank([r[: c + 1] for r in N]) > (rank([r[:c] for r in N]) if c else 0)]
    n += 1
print(n, "random matrices checked")

# The fold: elimination in double precision without and with a swap.
for rows in ([[1e-20, 1.0, 1.0], [1.0, 1.0, 2.0]], [[1.0, 1.0, 2.0], [1e-20, 1.0, 1.0]]):
    (a, u, s), (c, d, t) = rows
    f = c / a
    y = (t - f * s) / (d - f * u)
    print("pivot", a, "->", (float((s - u * y) / a), float(y)))
print("numpy.linalg.solve", np.linalg.solve([[1e-20, 1], [1, 1]], [1.0, 2.0]))
