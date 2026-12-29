from fractions import Fraction


def rref(M):
    R = [[Fraction(x) for x in row] for row in M]
    pivots = []
    for c in range(len(R[0])):
        r = len(pivots)
        rows = [i for i in range(r, len(R)) if R[i][c]]
        if not rows:
            continue
        R[r], R[rows[0]] = R[rows[0]], R[r]
        R[r] = [x / R[r][c] for x in R[r]]
        for i in range(len(R)):
            if i != r:
                f = R[i][c]
                R[i] = [x - f * y for x, y in zip(R[i], R[r])]
        pivots.append(c)
    return R, pivots


M = [[1, 2, -1, 4, 3],
     [2, 4,  1, 5, 9],
     [1, 2,  2, 1, 6]]
R, pivots = rref(M)
C = [[row[c] for c in pivots] for row in M]

# C times R. zip stops before the zero rows of R.
CR = [[sum(a * b for a, b in zip(row, col))
       for col in zip(*R)] for row in C]
assert CR == M
