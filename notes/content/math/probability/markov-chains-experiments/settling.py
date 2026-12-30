"""The proof of the convergence theorem on small chains, exactly.
    python3 settling.py > settling.txt
"""
from fractions import Fraction as F

CHAINS = {
    "A": [[0, 1, 0], [F(1, 3), F(1, 3), F(1, 3)], [F(1, 2), 0, F(1, 2)]],
    "B": [[F(1, 2), F(1, 2), 0], [0, 0, 1], [F(1, 2), F(1, 2), 0]],
    "C": [[0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1], [F(1, 2), F(1, 2), 0, 0]],
}


def times(a, b):
    return [[sum(x * y for x, y in zip(row, col)) for col in zip(*b)] for row in a]


def solve(P):
    """The stationary distribution, by elimination."""
    n = len(P)
    M = [[F(P[x][y]) - (x == y) for x in range(n)] + [F(0)] for y in range(n - 1)] + [[F(1)] * (n + 1)]
    for c in range(n):
        r = next(r for r in range(c, n) if M[r][c])
        M[c], M[r] = M[r], M[c]
        M[c] = [v / M[c][c] for v in M[c]]
        for r in range(n):
            if r != c:
                M[r] = [v - M[r][c] * w for v, w in zip(M[r], M[c])]
    return [row[-1] for row in M]


for name, P in CHAINS.items():
    n = len(P)
    power, m = P, 1
    while min(map(min, power)) == 0:
        power, m = times(power, P), m + 1
    eps = min(map(min, power))
    print(f"chain {name}: m = {m}, smallest chance after m moves = {eps}")
    pi = solve(P)
    lazy = [[(F(P[x][y]) + (x == y)) / 2 for y in range(n)] for x in range(n)]
    assert solve(lazy) == pi
    # two copies that move independently, stopped where they first meet
    for a in range(n):
        for b in range(a):
            apart, left = {(a, b): F(1)}, [F(1)]
            mu, nu = ([F(int(i == s)) for i in range(n)] for s in (a, b))
            for t in range(1, 8 * m + 1):
                new, met = {}, F(0)
                for (x, y), w in apart.items():
                    for u in range(n):
                        for v in range(n):
                            q = w * P[x][u] * P[y][v]
                            if u == v:
                                met += q
                            elif q:
                                new[u, v] = new.get((u, v), 0) + q
                if t == m:
                    late = met / left[-1]
                apart = new
                left.append(sum(new.values()))
                mu, nu = ([sum(d[x] * P[x][y] for x in range(n)) for y in range(n)] for d in (mu, nu))
                assert sum(abs(x - y) for x, y in zip(mu, nu)) / 2 <= left[t]
            assert all(left[j * m] <= (1 - eps) ** j for j in range(9))
            print(f"  from {a} and {b}: met within m moves {1 - left[m]} (at least {eps}); at move m, given not before: {late}")
print("in each: not met after jm moves at most (1 - eps)^j, distance at most the chance of not having met,")
print("and standing still half of the time leaves the stationary distribution as it is")
