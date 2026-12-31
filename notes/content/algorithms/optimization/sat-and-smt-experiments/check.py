"""Tests: python3 check.py. Compares the solver with brute force, checks every
"unsatisfiable" by an independent pass over the learned clauses, and compares
the circuits with Python's arithmetic."""

import random

from cdcl import Solver, luby
from circuits import Circuit, value
from measure import carry, commutes, midpoint, pigeons, random_3sat


def follows(clauses, clause):
    """Reverse unit propagation: with every literal of `clause` false, do the
    clauses run into a contradiction by unit propagation alone?"""
    true = {-l for l in clause}
    while True:
        for c in clauses:
            if any(l in true for l in c):
                continue
            free = [l for l in c if -l not in true]
            if not free:
                return True
            if len(free) == 1:
                true.add(free[0])
                break
        else:
            return False


def verify(n, clauses, **options):
    s = Solver(n, clauses, **options)
    answer = s.solve()
    if answer:
        assert all(any(s.true(l) for l in c) for c in clauses)
    elif s.learned:
        known = [list(c) for c in clauses]
        for c in s.learned:
            assert follows(known, c), c
            known.append(c)
        assert s.learned[-1] == []
    return answer


assert [luby(i) for i in range(1, 16)] == [1, 1, 2, 1, 1, 2, 4, 1, 1, 2, 1, 1, 2, 4, 8]

r = random.Random(1)
count = {True: 0, False: 0}
for _ in range(1000):
    n = r.randint(3, 10)
    f = random_3sat(n, r.uniform(1, 7), r)
    exists = any(all(any((x >> abs(l) - 1 & 1) == (l > 0) for l in c) for c in f) for x in range(1 << n))
    assert verify(n, f) == exists
    count[exists] += 1
print("random formulas against brute force:", count)

for _ in range(20):
    verify(60, random_3sat(60, 4.27, r))
for v in ((s1 * a, s2 * b, s3 * c) for a, b, c in ((1, 2, 3), (3, 1, 2), (2, 3, 1)) for s1 in (1, -1) for s2 in (1, -1) for s3 in (1, -1)):
    assert verify(10, carry(), order=list(v), restarts=False) is False
assert verify(*pigeons(5)) is False
assert verify(commutes("*", 4).n, commutes("*", 4).clauses) is False
print("proofs of unsatisfiable formulas: checked")

for _ in range(300):
    c = Circuit()
    x, y = c.number(8), c.number(8)
    a, b = r.randrange(256), r.randrange(256)
    for l, k in zip(x + y, c.constant(a, 8) + c.constant(b, 8)):
        c.clauses.append([l if k == c.one else -l])
    outs = [c.add(x, y)[0], c.sub(x, y), c.times(x, y)]
    bits = [c.below(x, y), c.below_signed(x, y), c.unequal(x, y)]
    s = Solver(c.n, c.clauses)
    assert s.solve() and s.decisions == 0  # the inputs determine every gate
    signed = lambda z: z - 256 if z > 127 else z
    assert [value(s, o) for o in outs] == [(a + b) % 256, (a - b) % 256, a * b % 256]
    assert [s.true(l) for l in bits] == [a < b, signed(a) < signed(b), a != b]
print("circuits against Python's arithmetic: 300 pairs")

java = {
    "(low + high) / 2": lambda l, h, wrap: int(wrap(l + h) / 2),
    "(low + high) >>> 1": lambda l, h, wrap: (l + h) >> 1,
    "low + (high - low) / 2": lambda l, h, wrap: l + (h - l) // 2,
}
for kind, f in java.items():
    wrap = lambda z: (z + 32) % 64 - 32
    exists = any(not l <= f(l, h, wrap) <= h for h in range(32) for l in range(h + 1))
    c, (low, high, mid) = midpoint(kind, bits=6)
    s = Solver(c.n, c.clauses)
    assert s.solve() == exists
    if exists:
        assert value(s, mid, signed=True) == f(value(s, low), value(s, high), wrap)
print("midpoints at 6 bits against every pair of ints")
