"""Every number in the note on the Poisson distribution that isn't read from bin-sizes.txt.

Exact unless a line says "simulated". Run: python3 check.py > check.txt
"""
from fractions import Fraction as F
from itertools import product
from math import ceil, comb, exp, factorial, log, sqrt
import re

import numpy as np
from scipy import stats

np.set_printoptions(legacy="1.25")
poi = stats.poisson.pmf


def head(title):
    print(f"\n== {title}")


def tv(p, q):
    """Total variation distance; p has a finite list of values, q is a Poisson mean."""
    p = np.asarray(p, float)
    k = np.arange(len(p))
    return 0.5 * (np.abs(p - poi(k, q)).sum() + stats.poisson.sf(len(p) - 1, q))


def poisson_binomial(ps):
    d = np.array([1.0])
    for p in ps:
        d = np.convolve(d, [1 - p, p])
    return d


head("40 points in 40 cells")
n, m = 40, 40
b = stats.binom(n, 1 / m)
print("k, binomial chance, Poisson chance, cells expected: binomial, Poisson")
for k in range(6):
    print(k, f"{b.pmf(k):.4f} {poi(k, 1):.4f} {m * b.pmf(k):.2f} {m * poi(k, 1):.2f}")
print(f"4 or more: {m * b.sf(3):.2f} {m * stats.poisson.sf(3, 1):.2f}")
print(f"(39/40)^40 = {float(F(39, 40) ** 40):.4f}, 1/e = {exp(-1):.4f}")
# exact law of the number of empty cells: add points one at a time
law = {0: F(1)}
for _ in range(n):
    new = {}
    for used, p in law.items():
        new[used] = new.get(used, 0) + p * F(used, m)
        if used < m:
            new[used + 1] = new.get(used + 1, 0) + p * F(m - used, m)
    law = new
empty = {m - u: float(p) for u, p in law.items()}
mean = sum(e * p for e, p in empty.items())
sd = sqrt(sum((e - mean) ** 2 * p for e, p in empty.items()))
print(f"empty cells: mean {mean:.2f}, sd {sd:.2f}")
print("P(empty <= k):", {k: float(f"{sum(p for e, p in empty.items() if e <= k):.2g}") for k in (6, 7, 8, 9, 10, 11)})
print("P(11 <= empty <= 18):", round(sum(p for e, p in empty.items() if 11 <= e <= 18), 3))

head("Pairs in one cell")


def pair_law(n, m):
    """Exact law of the number of pairs that share a cell, n points in m equal cells, as floats."""
    # ways[j][c]: weight of j points in the cells so far with c pairs; each cell with s points weighs 1/s!
    top = comb(n, 2)
    ways = np.zeros((n + 1, top + 1))
    ways[0, 0] = 1
    for _ in range(m):
        new = np.zeros_like(ways)
        for s in range(n + 1):
            c = comb(s, 2)
            w = 1 / factorial(s) if s < 171 else 0
            if s == 0:
                new += ways
            else:
                new[s:, c:] += w * ways[: n + 1 - s, : top + 1 - c]
        ways = new
    law = ways[n]
    return law / law.sum()


# the mean and variance by brute force on every small case
for nn, mm in [(2, 3), (4, 3), (5, 2), (5, 4), (6, 3)]:
    tot = mm**nn
    cs = [sum(t[i] == t[j] for i in range(nn) for j in range(i)) for t in product(range(mm), repeat=nn)]
    mean = F(sum(cs), tot)
    var = F(sum(c * c for c in cs), tot) - mean**2
    assert mean == F(comb(nn, 2), mm) and var == F(comb(nn, 2), mm) * (1 - F(1, mm))
    # and variance over mean of the counts is a straight line in the pairs
    for t in product(range(mm), repeat=nn):
        x = [t.count(c) for c in range(mm)]
        avg = F(nn, mm)
        ratio = sum((a - avg) ** 2 for a in x) / (mm - 1) / avg
        c = sum(a * (a - 1) // 2 for a in x)
        assert ratio == 1 + F(2 * mm, nn * (mm - 1)) * (c - F(comb(nn, 2), mm))
print("mean and variance of the pairs, and ratio = 1 + 2m/(n(m-1)) (pairs - expected), hold on all small cases")
law = pair_law(40, 40)
c = np.arange(len(law))
mu = (c * law).sum()
print(f"40 in 40: pairs {comb(40, 2)}, mean {mu:.3f}, sd {sqrt(((c - mu) ** 2 * law).sum()):.3f}, formula {sqrt(comb(40, 2) / 40 * 39 / 40):.3f}")
cdf = law.cumsum()
print("P(pairs <= k):", {k: float(f"{cdf[k]:.2g}") for k in range(0, 14)})
print("P(pairs >= k):", {k: float(f"{1 - cdf[k - 1]:.2g}") for k in range(24, 36)})
lo = int(np.searchsorted(cdf, 0.025))
hi = int(np.searchsorted(cdf, 0.975))
print(f"P({lo} <= pairs <= {hi}) = {cdf[hi] - cdf[lo - 1]:.4f}")

head("How good: 40 equal chances, and unequal ones")
print(f"TV(Bin(40,1/40), Poi(1)) = {tv(poisson_binomial([1 / 40] * 40), 1):.4f}, bound {40 / 1600}, with (1-e^-mu)/mu {40 / 1600 * (1 - exp(-1)):.4f}")
ps = np.array([0.002] * 100 + [0.01] * 80 + [0.05] * 20)
total = ps.sum()
d = poisson_binomial(ps)
print(f"100 at 0.2%, 80 at 1%, 20 at 5%: total {total:.3f}, sum p^2 {(ps**2).sum():.4f}, TV {tv(d, total):.4f}, variance {(ps * (1 - ps)).sum():.4f}")
print("  largest difference for one count:", round(abs(d - poi(np.arange(len(d)), total)).max(), 4))
print("  chance of 0..6, exact:", np.round(d[:7], 4), "Poisson:", np.round(poi(np.arange(7), total), 4))
print(f"  exactly two: {d[2]:.4f} against {poi(2, total):.4f}, a sum over {comb(200, 2)} pairs of machines; none is one product: {0.998**100 * 0.99**80 * 0.95**20:.4f}")
ps = np.array([0.5, 0.5] + [0.01] * 100)
print(f"two at 50% and 100 at 1%: sum p^2 {(ps**2).sum():.3f}, TV {tv(poisson_binomial(ps), ps.sum()):.4f}")
print(f"  no event at all: {poisson_binomial(ps)[0]:.4f} against {exp(-2):.4f}")
print("one part with p = 0.5: P(differ) = p(1 - e^-p) =", round(0.5 * (1 - exp(-0.5)), 4), "p^2 =", 0.25)
for p in np.linspace(0.001, 1, 500):
    x = [1 - p, p]
    assert abs(tv(x, p) - p * (1 - exp(-p))) < 1e-12  # the pairing is the best possible
print("TV(one 0/1 variable, Poisson) equals p(1 - e^-p) for 500 values of p")

big = [0.02] * 10000
print(f"10,000 at 2%: sum p^2 {10000 * 0.02**2:.1f}, divided by the mean {0.02}, TV {0.5 * (abs(stats.binom(10000, 0.02).pmf(np.arange(10001)) - poi(np.arange(10001), 200)).sum()):.4f}")

head("Splitting a Poisson count")
for mu, q in [(2, 0.3), (0.7, 0.01), (5, 0.5)]:
    for a, b_ in product(range(12), repeat=2):
        both = poi(a + b_, mu) * comb(a + b_, a) * q**a * (1 - q) ** b_
        assert abs(both - poi(a, q * mu) * poi(b_, (1 - q) * mu)) < 1e-14
print("kept and dropped: chance of (a, b) is the product of two Poisson chances, for a, b < 12 and three settings")

head("Variance over mean: how near 1 is near")
rng = np.random.default_rng(4)
for m, n in [(60, 60), (60, 120), (60, 600), (30, 60)]:
    x = rng.multinomial(n, [1 / m] * m, size=200000)
    r = x.var(1, ddof=1) / (n / m)
    print(f"simulated 200000: {n} events in {m} counts: ratio mean {r.mean():.3f}, sd {r.std():.3f}, formula {sqrt(2 * (n - 1) / (n * (m - 1))):.3f}, sqrt(2/m) {sqrt(2 / m):.3f}; 1.4 or more in {np.mean(r >= 1.4):.4f}, above 1 + 2 sd in {np.mean(r > 1 + 2 * sqrt(2 / m)):.4f}")

head("Flying bombs, Clarke 1946")
obs = {0: 229, 1: 211, 2: 93, 3: 35, 4: 7}
cells, bombs = 576, 537
last = bombs - sum(k * v for k, v in obs.items())
print("squares", sum(obs.values()) + 1, "bombs in the one square with 5 or more:", last)
mu = bombs / cells
print(f"mean {mu:.4f}")
print("expected:", [round(cells * poi(k, mu), 2) for k in range(5)], "5+:", round(cells * stats.poisson.sf(4, mu), 2))
pairs = sum(comb(k, 2) * v for k, v in obs.items()) + comb(last, 2)
e = comb(bombs, 2) / cells
s = sqrt(e * (1 - 1 / cells))
print(f"pairs {pairs}, expected {e:.1f}, sd {s:.1f}, {(pairs - e) / s:.2f} sd away")
var = (sum(k * k * v for k, v in obs.items()) + last**2 - bombs**2 / cells) / (cells - 1)
print(f"variance/mean {var / mu:.3f}; one sd of it {sqrt(2 / 575 * (1 - 1 / bombs)):.4f}")
print(f"Le Cam for one square: at most {bombs / cells**2:.4f}")
print(f"P(some square has 7 or more) about {1 - exp(-cells * stats.poisson.sf(6, mu)):.3f}")
ex = [cells * poi(k, mu) for k in range(5)] + [cells * stats.poisson.sf(4, mu)]
x2 = sum((o - q) ** 2 / q for o, q in zip([229, 211, 93, 35, 7, 1], ex))
print(f"chi-square {x2:.2f}, 4 degrees of freedom, P {stats.chi2.sf(x2, 4):.2f}")
row = sorted([k for k, v in obs.items() for _ in range(v)] + [last])
print(f"sorted so that the empty squares come first: {sum(row[:288])} bombs in one half, {sum(row[288:])} in the other, pairs still {sum(comb(k, 2) for k in row)}")
rng = np.random.default_rng(1)
N = 20000
counts = rng.multinomial(bombs, [1 / cells] * cells, size=N)
sim = (counts * (counts - 1) // 2).sum(1)
print(f"simulated {N}: pairs mean {sim.mean():.2f} sd {sim.std():.2f}; within 2 sd {np.mean(abs(sim - e) < 2 * s):.4f}; largest square 7 or more {np.mean(counts.max(1) >= 7):.4f}")
for aimed in (27, 43, 54):  # 5%, 8% and 10% aimed at 12 squares
    counts = rng.multinomial(bombs - aimed, [1 / cells] * cells, size=N)
    counts[:, :12] += rng.multinomial(aimed, [1 / 12] * 12, size=N)
    sim = (counts * (counts - 1) // 2).sum(1)
    print(f"simulated {N}, {aimed} aimed at 12 squares: {((sim.mean() - e) / s):.1f} sd above on average, more than 2 sd above in {np.mean(sim - e > 2 * s):.3f}")

for squares in (43, 100):
    counts = rng.multinomial(bombs - 43, [1 / cells] * cells, size=N)
    counts[:, :squares] += rng.multinomial(43, [1 / squares] * squares, size=N)
    sim = (counts * (counts - 1) // 2).sum(1)
    print(f"simulated {N}, 43 aimed at {squares} squares: more than 2 sd above in {np.mean(sim - e > 2 * s):.3f}")

# half of all bombs within 12.5 km (Evans and Delaney): a circular normal with that median radius, Clarke's 12 by 12 km in its middle
sigma = 12.5 / sqrt(2 * log(2))
side = np.arange(24) * 0.5 - 5.75
gx, gy = np.meshgrid(side, side)
w = np.exp(-(gx**2 + gy**2) / (2 * sigma**2))
print(f"normal scatter: standard deviation {sigma:.1f} km, corner against center {exp(-72 / (2 * sigma**2)):.3f}, expected pairs {comb(bombs, 2) * ((w / w.sum()) ** 2).sum():.1f} instead of {e:.1f}")

head("java.util.HashMap")
print("comment, load 0.5:", [f"{poi(k, 0.5):.8f}" for k in range(9)])
L = 75344 / 131072
bins = 131072
print("load", round(L, 4))
print("expected bins:", [round(bins * poi(k, L), 1) for k in range(8)])
print("8 or more at load 0.5, 0.575, 0.75:", [f"{stats.poisson.sf(7, x):.2e}" for x in (0.5, L, 0.75)])
print("9 or more at load 0.5, 0.575, 0.75:", [f"{stats.poisson.sf(8, x):.2e}" for x in (0.5, L, 0.75)])
print(f"some bin of 9+ among 2^20 bins at load 0.75: {1 - exp(-(2**20) * stats.poisson.sf(8, 0.75)):.3f}")
print(f"some bin of 9+ among 2^10 bins at load 0.75: {1 - exp(-(2**10) * stats.poisson.sf(8, 0.75)):.5f}")
print("expected bins of 9+ in this table", f"{bins * stats.poisson.sf(8, L):.5f}")
print("P(fullest bin holds k), bins taken as independent:", {k: round(exp(-bins * stats.poisson.sf(k, L)) - exp(-bins * stats.poisson.sf(k - 1, L)), 3) for k in range(5, 9)})
print("ratio 9+ at 0.75 to 0.5", round(stats.poisson.sf(8, 0.75) / stats.poisson.sf(8, 0.5), 1))
text = open("bin-sizes.txt").read()
for name, line in re.findall(r"^(\S.*)\n  keys.*\n  bins by size \{(.*)\}", text, re.M):
    sizes = {int(a): int(b) for a, b in (x.split("=") for x in line.split(", "))}
    N = sum(a * b for a, b in sizes.items())
    pr = sum(comb(a, 2) * b for a, b in sizes.items())
    e = comb(N, 2) / bins
    s = sqrt(e * (1 - 1 / bins))
    print(f"{name}: keys {N}, bins with something {bins - sizes[0]}, pairs {pr}, expected {e:.0f} sd {s:.0f}, z {(pr - e) / s:.2f}")

print("distinct 31x + y over the cells of the map:", len({31 * (i // 300) + i % 300 for i in range(75344)}))

head("Birthdays as weakly dependent pairs")
n, m = 23, 365
mu = comb(n, 2) / m
none = 1.0
for i in range(n):
    none *= (m - i) / m
law = pair_law(n, m)
print(f"pairs {comb(n, 2)}, mean {mu:.4f}, P(no pair) exact {none:.4f} (law {law[0]:.4f}), Poisson {exp(-mu):.4f}")
nb = 2 * n - 3
b1 = comb(n, 2) * nb / m**2
b2 = comb(n, 2) * (nb - 1) / m**2
print(f"neighbours of a pair, itself included: {nb}; b1 {b1:.4f} b2 {b2:.4f}; bound min(1, 1/mu)(b1+b2) = {min(1, 1 / mu) * (b1 + b2):.4f}")
print(f"exact TV {tv(law, mu):.4f}; difference at 0 {abs(none - exp(-mu)):.4f}")
print("exact law 0..5", np.round(law[:6], 4), "Poisson", np.round(poi(np.arange(6), mu), 4))

head("Batches and moving rates")
for size in (4,):
    print(f"calls that fail at random and are tried {size} times: variance/mean {size**2 / size}")
rng = np.random.default_rng(2)
N = 10**6
calls = 4 * rng.poisson(0.5, N)
print(f"no failed call in a minute: {exp(-0.5):.3f}; Poisson with mean 2 would give {exp(-2):.3f}")
print(f"simulated: 4 tries for each of Poisson(0.5) failures: mean {calls.mean():.3f} variance {calls.var():.3f}, none {np.mean(calls == 0):.3f}")
for hours in (1, 24):
    m1, v1 = 2 * hours / 24, 9 * (hours / 24) ** 2
    print(f"moving rate counted over {hours} hours: variance/mean {(m1 + v1) / m1:.4f}")
rate = np.where(rng.random(N) < 0.1, 11, 1)
x = rng.poisson(rate)
print(f"simulated: rate 1 on 9 days of 10, 11 on the tenth: mean {x.mean():.3f} variance {x.var():.3f}, rate variance {rate.var():.3f}")

head("Three incidents in a day, two a week")
r = 2 / 7
p3 = stats.poisson.sf(2, r)
print(f"P(3 or more on a given day) = {p3:.5f}, days a year {365 * p3:.2f}, at least one such day {1 - (1 - p3) ** 365:.3f}")
print(f"4 or more: {stats.poisson.sf(3, r):.6f}, days a year {365 * stats.poisson.sf(3, r):.3f}, at least one {1 - (1 - stats.poisson.sf(3, r)) ** 365:.3f}")
tail = stats.poisson.sf(1, r)
print(f"two or more in the 24 hours after an incident: {tail:.4f}; times {365 * r:.1f} incidents a year: {365 * r * tail:.2f}")
rng = np.random.default_rng(3)
N = 40000
hit3 = hit4 = hit5 = 0
for _ in range(N):
    t = np.sort(rng.random(rng.poisson(365 * r)) * 365)
    hit3 += bool(len(t) > 2 and (t[2:] - t[:-2]).min() <= 1)
    hit4 += bool(len(t) > 3 and (t[3:] - t[:-3]).min() <= 1)
    hit5 += bool(len(t) > 4 and (t[4:] - t[:-4]).min() <= 1)
se = lambda q: sqrt(q * (1 - q) / N)
print(f"simulated {N} years, any 24 hours: 3 or more {hit3 / N:.4f} (se {se(hit3 / N):.4f}), 4 or more {hit4 / N:.4f} (se {se(hit4 / N):.4f}), 5 or more {hit5 / N:.4f} (se {se(hit5 / N):.4f})")

head("Nothing seen in n tries")
print("ln 20 =", round(log(20), 4))
for n in (10, 30, 100, 300, 1000):
    p = 1 - 0.05 ** (1 / n)
    print(n, f"exact {p:.5f}, 3/n {3 / n:.5f}, ratio {3 / n / p:.3f}")
    assert p < log(20) / n < 3 / n
N, n = 1000, 300
for K in range(6, 12):
    print(f"{K} bad of {N}, none among {n} checked: {comb(N - K, n) / comb(N, n):.4f}; put back {(1 - K / N) ** n:.4f}")
k = np.arange(0, 11)
h = stats.hypergeom(1000, 10, 300)
print("10 bad: variance without putting back", round(h.var(), 4), "with", round(stats.binom(300, 0.01).var(), 4), "ratio", round(h.var() / stats.binom(300, 0.01).var(), 4), "(N-n)/(N-1) =", round(700 / 999, 4))
for n in (10, 30, 300):
    hh, bb = stats.hypergeom(1000, 10, n).pmf(np.arange(n + 1)), stats.binom(n, 0.01).pmf(np.arange(n + 1))
    print(f"n={n}: TV(without, with) {0.5 * abs(hh - bb).sum():.4f}, chance of a repeat {1 - np.prod(1 - np.arange(n) / 1000):.4f}, n(n-1)/2N {comb(n, 2) / 1000:.4f}")
