"""Tests snippets.py against other implementations, and recomputes every
number the note gives about them. Run: python3 check.py (a few seconds)."""
import ast
import bisect
import math
import pathlib
import random
import re

import snippets
from snippets import first_true, mom, power, root, select, sort_count

random.seed(1)

# Each snippet against the library or brute force, on short lists full of ties.
for _ in range(3000):
    A = [random.randrange(20) for _ in range(random.randint(1, 40))]
    s, t = sorted(A), random.randrange(-1, 22)
    n = len(s)
    at_least = first_true(0, n, lambda i: s[i] >= t)
    above = first_true(0, n, lambda i: s[i] > t)
    assert at_least == bisect.bisect_left(s, t)
    assert above == bisect.bisect_right(s, t)
    # last index <= t, and how many t there are
    assert above - 1 == max((i for i in range(n) if s[i] <= t), default=-1)
    assert above - at_least == s.count(t)
    # the library call the note prints
    ok = lambda i: s[i] >= t
    lo, hi = sorted(random.choices(range(n + 1), k=2))
    assert lo + bisect.bisect_left(range(lo, hi), True, key=ok) == first_true(lo, hi, ok)
    k = random.randint(1, n)
    assert select(A, k) == s[k - 1] == select(A, k, mom)
    pairs = sum(A[i] > A[j] for i in range(n) for j in range(i + 1, n))
    assert sort_count(A) == (s, pairs)
    x, e = random.randint(-9, 9), random.randint(0, 60)
    assert power(x, e) == x**e
    c, eps = random.uniform(-50, 50), 10 ** random.uniform(-9, 0)
    assert 0 <= math.cbrt(c) - root(lambda x: x**3 - c, -5, 5, eps) <= eps + 1e-12
    m = random.randrange(10**6)
    assert first_true(0, m + 2, lambda r: r * r > m) - 1 == math.isqrt(m)
print("snippets agree with bisect, sorted, brute force and **")

# Smallest capacity that ships weights in order within some days.
def days(w, cap):
    d, load = 1, 0
    for x in w:
        if load + x > cap:
            d, load = d + 1, 0
        load += x
    return d
for _ in range(500):
    w = [random.randint(1, 9) for _ in range(random.randint(1, 8))]
    D = random.randint(1, 5)
    got = first_true(max(w), sum(w), lambda c: days(w, c) <= D)
    assert got == next(c for c in range(max(w), sum(w) + 1) if days(w, c) <= D)

# root: number of evaluations, result, and the guard
calls = 0
def f(x):
    global calls
    calls += 1
    return x * x - 2
r = root(f, 1, 2, 0.01)
assert calls == math.floor(math.log2(1 / 0.01)) + 1
print(f"root of x^2 - 2, eps 0.01: {r}, {calls} evaluations, {math.sqrt(2) - r:.1e} below")
print(f"spacing of floats at 10^12: {math.ulp(1e12):.1e}")
a, b = 1e12, 1e12 + 1
for step in range(10_000):  # the loop without its guard
    m = (a + b) / 2
    a, b = (m, b) if m <= 1e12 + 1 / 3 else (a, m)
print(f"without the guard, eps 1e-6 at 10^12: still {b - a:.1e} wide after 10,000 steps")
got = root(lambda x: x - (1e12 + 1 / 3), 1e12, 1e12 + 1, 1e-6)
assert abs(got - (1e12 + 1 / 3)) <= math.ulp(1e12)

assert abs(root(lambda x: 1 / x, -1, 2, 1e-9)) < 1e-9  # a change of sign without a root

# mom leaves at most 7n/10 + 6 on either side, and select(S, k, mom) stays linear
work = 0
def counted(S):
    global work
    work += len(S)
    return mom(S)
for n in [6, 7, 11, 24, 99, 1000, 5001]:
    for shape in (lambda: random.sample(range(n), n), lambda: list(range(n)), lambda: list(range(n))[::-1]):
        S = shape()
        w = mom(S)
        assert max(sum(x < w for x in S), sum(x > w for x in S)) <= 7 * n / 10 + 6
n = 20001
runs = []
for _ in range(100):
    looked = 0
    def pick(S):
        global looked
        looked += len(S)
        return random.choice(S)
    select(random.sample(range(n), n), n // 2 + 1, pick)
    runs.append(looked / n)
print(f"select, median of {n}: {sum(runs) / len(runs):.2f} n elements partitioned on average, "
      f"theory {2 * (1 + math.log(2)):.2f} n")
# always the first element as pivot, on sorted input
looked = 0
def first(S):
    global looked
    looked += len(S)
    return S[0]
select(list(range(1000)), 1000, first)
assert looked == 1000 * 1001 / 2

# The mistakes
def rewritten(old, new, name):
    source = open(snippets.__file__).read()
    assert source.count(old) == 1, old
    space = {}
    exec(source.replace(old, new), space)
    return space[name]
strict = rewritten("L[i] <= r", "L[i] < r", "sort_count")
assert strict([1, 1])[1] == 1 and sort_count([1, 1])[1] == 0
print("sort_count([1, 1]) with < for <=:", strict([1, 1])[1])
# equals kept with the larger ones: a list of equal keys never shrinks
S = [7] * 50
w = random.choice(S)
assert [x for x in S if not x < w] == S
# lo = mid with mid rounded down
lo, hi = 0, 1
assert (lo + hi) // 2 == lo

def multiplications(n, calls):
    if n == 0:
        return 0
    return calls * multiplications(n // 2, calls) + (2 if n % 2 else 1)
print("power, n = 1000:", multiplications(1000, 1), "multiplications, or",
      multiplications(1000, 2), "when it calls itself twice")

def fib_calls(n):
    return 1 if n < 2 else 1 + fib_calls(n - 1) + fib_calls(n - 2)
print("calls of naive fib(30):", f"{fib_calls(30):,}")

# The note prints whole functions, and the lines it points at are the ones it means
here = pathlib.Path(__file__).parent
source = (here / "snippets.py").read_text()
lines = source.splitlines()
note = (here.parent / "divide-and-conquer.mdx").read_text()
spans = {f"{d.lineno}-{d.end_lineno}" for d in ast.parse(source).body if isinstance(d, ast.FunctionDef)}
printed = re.findall(r'snippets.py" lines="([\d-]+)"', note)
assert len(printed) == 5 and set(printed) <= spans, (printed, spans)
assert "break" in lines[int(re.search(r'on="root" do="\d+-(\d+)"', note)[1]) - 1]
assert "<=" in lines[int(re.search(r'on="count" do="(\d+)"', note)[1]) - 1]
print("the note's listings are whole functions")
