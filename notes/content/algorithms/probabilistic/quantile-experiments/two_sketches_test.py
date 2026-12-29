"""Checks two_sketches.py on stream.u16.gz against the sorted values, and
prints the numbers the note takes from it.  python3 two_sketches_test.py > two_sketches_test.txt
"""
import gzip
import json
import os
import random
from bisect import bisect_left, bisect_right
from math import ceil, log

import two_sketches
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
SEVEN = (.5, .75, .9, .95, .99, .995, .999)  # what quant.py asked DataSketches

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
      f" p99 = {dd.quantile(.99):,.0f}, p99.5 = {dd.quantile(.995):,.0f}")
year = 365.25 * 86400e6
print(f"  a microsecond to a year: {log(year) / log(dd.gamma):.0f} buckets")

# small inputs, where q * n is rarely whole
rng = random.Random(7)
for _ in range(2000):
    few = [rng.choice((1, 3, 100, 101, 5000)) for _ in range(rng.randint(1, 12))]
    dd = DDSketch()
    for x in few:
        dd.add(x)
    q = rng.randint(1, 100) / 100
    v = sorted(few)[max(1, ceil(q * len(few) - 1e-9)) - 1]
    assert abs(dd.quantile(q) / v - 1) <= .01 + 1e-9, (few, q)

for scale in range(20, -11, -1):  # an exponential histogram's factor is 2^(2^-scale)
    used = ceil(log(ranked[-1], 2) * 2**scale) - ceil(log(ranked[0], 2) * 2**scale) + 1
    if used <= 160:
        b = 2**2**-scale
        print(f"finest exponential histogram in 160 buckets: factor 2^(1/{2**scale}), {used} buckets, {(b - 1) / (b + 1):.1%}")
        break


class NoCoin(KLL):
    """Always keeps the first of each pair."""
    def tidy(self):
        coin, two_sketches.randrange = two_sketches.randrange, lambda _: 0
        super().tidy()
        two_sketches.randrange = coin


class Even(KLL):
    """The same room on every level."""
    def rooms(self):
        return [self.k] * len(self.levels)


def off(sketch):
    """The worst error in position at 199 percentiles."""
    pairs, answers, seen = sorted((x, 2**h) for h, level in enumerate(sketch.levels) for x in level), [], 0
    for value, count in pairs:  # what sketch.quantile() does, for all of them at once
        seen += count
        while len(answers) < 199 and GRID[4::5][len(answers)] * n < seen + 1e-6:
            answers.append(value)
    assert answers[98] == sketch.quantile(.495)
    return max(off_in_position(q, a) for q, a in zip(GRID[4::5], answers))


def run(kind, k, seeds=20):
    """Largest error and size over the runs, each with its own coins."""
    errors, at_seven, sizes, sketches = [], [], [], []
    for seed in range(seeds):
        random.seed(seed)
        sketch, most = kind(k), 0
        for x in stream:
            sketch.add(x)
            most = max(most, sum(map(len, sketch.levels)))
        assert sum(len(level) << h for h, level in enumerate(sketch.levels)) == n
        errors.append(off(sketch))
        at_seven.append(max(off_in_position(q, sketch.quantile(q)) for q in SEVEN))
        sizes.append(most)
        sketches.append(sketch)
    print(f"{kind.__name__}, k = {k}, {seeds} runs: never more than {max(sizes)} values in {len(sketch.levels)} levels;"
          f" worst position error of a run {min(errors):.2%} to {max(errors):.2%}"
          f" at 199 percentiles, up to {max(at_seven):.2%} at DataSketches' seven")
    return sketches


runs = run(KLL, 200)
for q in (.5, .9, .99, .995, .999):
    a = [sketch.quantile(q) for sketch in runs]
    print(f"  p{100 * q:g}: {min(a):,} to {max(a):,}, true {true(q):,}")
run(KLL, 400)
run(NoCoin, 200, seeds=1)  # no coins, so every run is the same
run(Even, 54)  # about the same room in all


with open(os.path.join(HERE, "../../../../src/figures/algorithms/probabilistic/quantile-sketches/stack/data.json")) as f:
    drawn = json.load(f)["levels"]
random.seed(0)
tosses, coin = 0, two_sketches.randrange


def counting(m):
    global tosses
    tosses += 1
    return coin(m)


two_sketches.randrange = counting
sketch = KLL()
for x in stream:
    sketch.add(x)
two_sketches.randrange = coin
assert tosses == sum(level["halved"] for level in drawn)
assert [level["values"] for level in drawn] == [sorted(level) for level in sketch.levels]
print("  halvings per level, from the bottom:", [level["halved"] for level in drawn])

errors = []
for seed in range(20):
    random.seed(seed)
    all_dd, all_kll = DDSketch(), KLL()
    for i in range(100):
        d, k = DDSketch(), KLL()
        for x in stream[i * n // 100:(i + 1) * n // 100]:
            if seed == 0:
                d.add(x)
            k.add(x)
        assert len(k.levels) > 1
        all_dd.merge(d)
        all_kll.merge(k)
    if seed == 0:
        whole = DDSketch()
        for x in stream:
            whole.add(x)
        assert all_dd.count == whole.count
    assert sum(len(level) << h for h, level in enumerate(all_kll.levels)) == n
    errors.append(off(all_kll))
print(f"100 pieces of 1,000 merged one after another: DDSketch identical to one pass; KLL, 20 runs,"
      f" worst position error of a run {min(errors):.2%} to {max(errors):.2%}")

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

day = range(1_797_811_200, 1_797_811_200 + 86400)  # 21 December 2026, in Unix time
dd = DDSketch()
print(f"1% of a Unix time in December 2026 is {.01 * day[0] / 86400:.0f} days; a day of them falls into"
      f" {len({ceil(log(t, dd.gamma)) for t in day})} DDSketch bucket(s)")
