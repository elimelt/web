"""Checks two_sketches.py on stream.u16.gz against the sorted values, and
prints the numbers the note takes from it.  python3 two_sketches_test.py
"""
import gzip
import os
import random
from bisect import bisect_left, bisect_right
from math import ceil, log

from two_sketches import KLL, DDSketch

HERE = os.path.dirname(os.path.abspath(__file__))
raw = gzip.open(os.path.join(HERE, "stream.u16.gz")).read()
stream = [raw[i] | raw[i + 1] << 8 for i in range(0, len(raw), 2)]
ranked = sorted(stream)
n = len(ranked)


def true(q):
    return ranked[min(n, max(1, ceil(q * n - 1e-9))) - 1]


def off_in_position(q, answer):
    a, b = bisect_left(ranked, answer) / n, bisect_right(ranked, answer) / n
    return 0 if a <= q <= b else min(abs(a - q), abs(b - q))


GRID = [i / 1000 for i in range(1, 1000)]

print(f"{n:,} values, {ranked[0]} to {ranked[-1]:,}")
for q in (.5, .9, .99, .995):
    v = true(q)
    print(f"  p{100 * q:g} is {v:,}; within 1% of the values: {true(q - .01):,} to {true(min(1, q + .01)):,};"
          f" within 1% of it: {.99 * v:,.0f} to {1.01 * v:,.0f}"
          f" ({bisect_right(ranked, 1.01 * v) / n - bisect_left(ranked, .99 * v) / n:.2%} of the values)")

dd = DDSketch()
for x in stream:
    dd.add(x)
worst = max(abs(dd.quantile(q) / true(q) - 1) for q in GRID)
assert worst <= .01 + 1e-9
print(f"DDSketch, 1%: {len(dd.count)} buckets used, {max(dd.count) - min(dd.count) + 1} from lowest to highest,"
      f" ln(max/min)/ln(gamma) = {log(ranked[-1] / ranked[0]) / log(dd.gamma):.0f}; worst value error {worst:.2%};"
      f" p99.5 = {dd.quantile(.995):,.0f}")
year = 365.25 * 86400e6
print(f"  a microsecond to a year: {log(year) / log(dd.gamma):.0f} buckets")

answers, errors, sizes = {q: [] for q in (.5, .9, .99, .995)}, [], []
for seed in range(20):
    random.seed(seed)
    kll = KLL()
    most = 0
    for x in stream:
        kll.add(x)
        most = max(most, sum(map(len, kll.levels)))
    assert sum(len(level) << h for h, level in enumerate(kll.levels)) == n
    sizes.append(most)
    errors.append(max(off_in_position(q, kll.quantile(q)) for q in GRID[4::5]))
    for q in answers:
        answers[q].append(kll.quantile(q))
print(f"KLL, k = 200, 20 runs: never more than {max(sizes)} values in {len(kll.levels)} levels;"
      f" worst position error of a run {min(errors):.2%} to {max(errors):.2%}")
for q, a in answers.items():
    print(f"  p{100 * q:g}: {min(a):,} to {max(a):,}, true {true(q):,}")

random.seed(1)
all_dd, all_kll = DDSketch(), KLL()
for i in range(1000):
    d, k = DDSketch(), KLL()
    for x in stream[i * n // 1000:(i + 1) * n // 1000]:
        d.add(x)
        k.add(x)
    all_dd.merge(d)
    all_kll.merge(k)
assert all_dd.count == dd.count
print(f"1,000 pieces merged: DDSketch identical to one pass; KLL holds {sum(map(len, all_kll.levels))} values,"
      f" worst position error {max(off_in_position(q, all_kll.quantile(q)) for q in GRID[4::5]):.2%}")
assert sum(len(level) << h for h, level in enumerate(all_kll.levels)) == n

eight = [3, 8, 12, 15, 21, 40, 41, 90]
for first in (0, 1):
    kept = eight[first::2]
    print("keep", kept, "count at or below:", [2 * sum(k <= x for k in kept) for x in eight])

# base 2^(1/32) and 2^(1/16): joining neighbours gives the coarse histogram
fine, coarse, joined = DDSketch(), DDSketch(), DDSketch()
fine.gamma, coarse.gamma = 2**(1 / 32), 2**(1 / 16)
for x in stream:  # indices rounded first, so that powers of two fall on their edge
    fine.count[ceil(round(log(x, 2) * 32, 9))] += 1
    coarse.count[ceil(round(log(x, 2) * 16, 9))] += 1
for i, c in fine.count.items():
    joined.count[ceil(i / 2)] += c
ok = joined.count == coarse.count
assert ok
print("base 2^(1/32) with neighbours joined equals base 2^(1/16):", ok)
