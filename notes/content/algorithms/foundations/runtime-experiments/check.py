"""Recomputes every number in the note. Counts only, nothing is timed.

python3 check.py           prints the numbers and checks the closed forms
python3 check.py --write   also records counts.json and reach.json for the figures
"""
import json
import math
import sys
from fractions import Fraction
from itertools import permutations
from pathlib import Path

from five_programs import calls, count, grow, halve, pairs, strides

SIZES = {halve: 1024, pairs: 1024, grow: 1024, strides: 1024, calls: 10}


def lg(n):
    return n.bit_length() - 1


# The five programs, against closed forms at every size up to 300 (calls: 14).
for n in range(1, 301):
    assert count(halve, n) == lg(n)
    assert count(pairs, n) == n * (n - 1) // 2
    assert count(grow, n) == 2 ** (lg(n) + 1) - 1
    assert n <= count(grow, n) <= 2 * n - 1
    assert count(strides, n) == sum(-(-n // i) for i in range(1, n + 1))
for n in range(15):
    assert count(calls, n) == 2 ** (n + 1) - 1

counts = {p.__name__: {"n": n, "at_n": count(p, n), "at_2n": count(p, 2 * n)} for p, n in SIZES.items()}
for name, c in counts.items():
    print(f"{name:8} {c}  x{c['at_2n'] / c['at_n']:.3f}")
if "--write" in sys.argv:
    Path(__file__).with_name("counts.json").write_text(json.dumps(counts, indent=1) + "\n")

# One factor covers every doubling of the first four programs from n = 2 on.
worst = max(count(p, 2 * n) / count(p, n) for p in (halve, pairs, grow, strides) for n in range(2, 151))
assert worst == 6 == count(pairs, 4) / count(pairs, 2)

print("grow at 63 and 64:", count(grow, 63), count(grow, 64))

# So from 2 items on, T(n) <= T(2) / C * n^(log2 C) at every power of two.
for p in (halve, pairs, grow, strides):
    for k in range(9):
        assert count(p, 2 ** (k + 1)) <= 6**k * count(p, 2)
print("calls at 40 over calls at 20:", (2**41 - 1) / (2**21 - 1))


def strides_closed(n):
    """Sum of ceil(n / i), in about 2 sqrt(n) terms."""
    total, i = 0, 1
    while i <= n:  # floor((n-1)/i) is constant on runs of i
        q = (n - 1) // i
        last = (n - 1) // q if q else n
        total += (q + 1) * (last - i + 1)
        i = last + 1
    return total


assert all(strides_closed(n) == count(strides, n) for n in range(1, 200))
print("strides doubles by", [(n, round(strides_closed(2 * n) / strides_closed(n), 3)) for n in (1024, 10**6, 10**9)])
print("strides / (n ln n) at 10^6:", round(strides_closed(10**6) / (10**6 * math.log(10**6)), 3))


# calls repeats itself: how many calls are left if each argument is worked out once.
def cached_calls(n):
    made = 0
    seen = set()

    def go(k):
        nonlocal made
        made += 1
        if k > 0 and k not in seen:
            seen.add(k)
            go(k - 1)
            go(k - 1)

    go(n)
    return made, len(seen) + 1


assert all(cached_calls(n)[0] == 2 * n + 1 for n in range(100))
print("calls(20) with a cache: calls, different arguments", cached_calls(20))

# The quadratic of the definition.
f = lambda n: 3 * n * n + 10 * n + 5
print("f(2n)/f(n):", [(n, round(f(2 * n) / f(n), 2)) for n in (1, 10, 100, 1000)], "f(10), f(11):", f(10), f(11), 4 * 11**2)
for c in (Fraction(18), Fraction(4), Fraction(31, 10), Fraction(3)):
    bad = [n for n in range(1, 100_000) if f(n) > c * n * n]
    print("  c =", float(c), "holds from n =", 1 if not bad else "never" if bad[-1] == 99_999 else bad[-1] + 1)


# Insertion sort: fewest and most comparisons over every order of n items.
def insertion_comparisons(a):
    a, made = list(a), 0
    for i in range(1, len(a)):
        j = i
        while j > 0:
            made += 1
            if a[j - 1] <= a[j]:
                break
            a[j - 1], a[j] = a[j], a[j - 1]
            j -= 1
    assert a == sorted(a)
    return made


for n in range(1, 8):
    every = [insertion_comparisons(p) for p in permutations(range(n))]
    assert (min(every), max(every)) == (n - 1, n * (n - 1) // 2)
    # The average over all orders: n(n-1)/4 swaps, and one more comparison per
    # item unless it goes all the way to the front.
    average = Fraction(n * (n - 1), 4) + n - sum(Fraction(1, i) for i in range(1, n + 1))
    assert Fraction(sum(every), len(every)) == average
print("insertion sort, 1,000 items: sorted", insertion_comparisons(range(1000)),
      "reversed", insertion_comparisons(range(1000, 0, -1)),
      "average", round(1000 * 999 / 4 + 1000 - sum(1 / i for i in range(1, 1001))), "n^2 / 4", 1000**2 // 4)

# What doubling can't see.
lgf = math.log2
print("n^2 log n doubles by", [round(4 * lgf(2 * n) / lgf(n), 2) for n in (10**3, 10**6, 10**9)])
print("n log n doubles by", [round(2 * lgf(2 * n) / lgf(n), 2) for n in (10**3, 10**6, 10**9)])
print("at 500 items: n^2", 500**2, "100 n log2 n", round(100 * 500 * lgf(500)))
assert all(n * n < 100 * n * lgf(n) for n in range(2, 997))
print("n^2 is below 100 n log2 n up to n =", max(n for n in range(2, 5000) if n * n < 100 * n * lgf(n)))
print("2^n is below n^10 for n = 2 to", max(n for n in range(2, 500) if 2**n < n**10))
assert all(2**n < n**10 for n in range(2, 59))


# Largest n that fits in a budget of steps.
def largest(cost, budget):
    lo, hi = 1, 2
    while cost(hi) <= budget:
        lo, hi = hi, 2 * hi
    while hi - lo > 1:
        mid = (lo + hi) // 2
        lo, hi = (mid, hi) if cost(mid) <= budget else (lo, mid)
    return lo


def log_steps(n):
    return n * lgf(n)


COSTS = {
    "n log2 n": log_steps,
    "n^2": lambda n: n**2,
    "n^3": lambda n: n**3,
    "2^n": lambda n: 2**n,
    "n!": math.factorial,
}
# In a second, on a computer of 10^9 steps a second and on one 10^k times as fast.
reach = {name: [largest(cost, 10 ** (9 + k)) for k in range(10)] for name, cost in COSTS.items()}
for name, row in reach.items():
    print(f"{name:9}", *(f"{n:,}" for n in row))
print("speed-up for 58 items at 2^n:", 2**58 / 10**9, " for twice 31,622 at n^2:", (2 * 31622) ** 2 / 31622**2)
if "--write" in sys.argv:
    Path(__file__).with_name("reach.json").write_text(json.dumps(reach, indent=1) + "\n")
