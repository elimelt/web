"""Checks the four programs printed in the note, and the counts in its text.

    python3 check.py        # about 10 s, no timings
"""
import random
from itertools import combinations
from heapq import merge
from math import dist, inf, nextafter, sqrt

import closest_pair
from bisection import bisection
from closest_pair import closest
from interval_sums import count
from karatsuba import karatsuba

r = random.Random(0)


def brute(points):
    return min((dist(a, b) for a, b in combinations(points, 2)), default=inf)


tried = 0
for t in range(6000):
    n, m = r.randint(0, 60), r.choice([5, 20, 1000])
    if t % 2:  # small grids: many duplicates and equal coordinates
        P = [(r.randint(0, m), r.randint(0, m)) for _ in range(n)]
    else:
        P = [(r.random() * m, r.random() * m) for _ in range(n)]
    assert closest(P) == brute(P)
    tried += 1
    if t % 5 == 0:  # one vertical line: every point is in every strip
        P = [(3, y) for _, y in P]
        assert closest(P) == brute(P)
        tried += 1
print(f"closest_pair.py agrees with all pairs on {tried} inputs")

for cutoff in (1, 2, 3, 8, 64):
    for _ in range(2000):
        a, b = r.getrandbits(r.randint(0, 300)), r.getrandbits(r.randint(0, 300))
        assert karatsuba(a, b, cutoff) == a * b
    for a in range(70):
        for b in range(70):
            assert karatsuba(a, b, cutoff) == a * b
print("karatsuba.py agrees with a * b")

for _ in range(3000):
    A = [r.randint(-9, 9) for _ in range(r.randint(0, 25))]
    l, u = sorted((r.randint(-30, 30), r.randint(-30, 30)))
    runs = combinations(range(len(A) + 1), 2)
    assert count(A, l, u) == sum(l <= sum(A[i:j]) <= u for i, j in runs)
print("interval_sums.py agrees with all runs on 3000 lists")

calls = 0


def f(x):
    global calls
    calls += 1
    return x * x - 2


c = bisection(f, 1, 2, 1e-6)
assert abs(c - sqrt(2)) <= 1e-6
used = calls
c0 = bisection(f, 1, 2, 1e-30)  # finer than floats go: ends between neighbors
assert c0 <= sqrt(2) <= nextafter(c0, inf)
print(f"bisection.py: {c:.7f} after {used} evaluations")

# Counts used in the text.
n, half = 1000, 500
print("pairs", n * (n - 1) // 2, "inside halves", half * (half - 1), "crossing", half * half)


def items(m):
    return 0 if m < 2 else m + items(m // 2) + items(m - m // 2)


print("items looked at by all merges, 1,000 items halved:", items(n))


# Distances computed when all points stand on one vertical line.
def distances(points, closest=closest, space=vars(closest_pair)):
    seen = 0

    def counted(p, q):
        nonlocal seen
        seen += 1
        return dist(p, q)

    space["dist"] = counted
    found = closest(points)
    space["dist"] = dist
    return seen, found


def per_call(points):
    """As closest(), but each call uses only the delta of its own two halves."""
    seen = 0

    def solve(p):
        nonlocal seen
        if len(p) < 2:
            return p, inf
        mid = len(p) // 2
        line = p[mid][0]
        (a, da), (b, db) = solve(p[:mid]), solve(p[mid:])
        best = min(da, db)
        by_y = list(merge(a, b, key=lambda q: q[1]))
        strip = [q for q in by_y if abs(q[0] - line) < best]
        for i, q in enumerate(strip):
            for s in strip[i + 1:]:
                if s[1] - q[1] >= best:
                    break
                seen += 1
                best = min(best, dist(q, s))
        return by_y, best

    found = solve(sorted(points))[1]
    return seen, found


src = open(closest_pair.__file__).read()
stop = "if strip[j][1] - q[1] >= best:"
assert stop in src
space = {}
exec(src.replace(stop, "if False:"), space)

shared, own = [], []
for seed in range(200):
    r = random.Random(seed)
    line = [(0.0, i + r.random() * 0.5) for i in range(1000)]
    (a, x), (b, y) = distances(line), per_call(line)
    assert x == y
    shared.append(a)
    own.append(b)
    if seed == 0:
        without, z = distances(line, space["closest"], space)
        assert x == z
print("1,000 points on one vertical line, 200 times: distances computed")
for name, v in (("closest_pair.py", shared), ("delta kept per call", own)):
    print(f"  {name}: {min(v)} to {max(v)}, median {sorted(v)[100]}")
print("  without the early break:", without)
print("one cut of Karatsuba leaves", 3 / 4, "; 11 cuts of 2,048 digits leave", 3**11, "of", 4**11)
