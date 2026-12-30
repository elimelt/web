"""Every number on the page that a computer had to work out.

    python3 checks.py > checks.txt

Exact where it says so. fathers-and-sons.json holds the 481 sons in Galton's
notebook, from the GaltonFamilies table of the R package HistData.
timings.json was recorded once by timings.py.
"""
import json
from fractions import Fraction as F
from itertools import product
from math import acos, degrees, sqrt
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent


def title(text):
    print(f"\n# {text}")


def mean(values, chances):
    return sum(v * p for v, p in zip(values, chances))


title("Sides of 3 and 4 (exact)")
for angle in (0, 45, 60, 90, 112, 135, 180):
    r = np.cos(np.radians(angle))
    print(f"{angle:4d} degrees  r = {r:+.3f}  sum {sqrt(25 + 24 * r):.2f}  difference {sqrt(25 - 24 * r):.2f}")
print(f"the sum is 4 at r = -3/8, {degrees(acos(-3 / 8)):.1f} degrees")
print(f"at 60 degrees: 2 of X leaves {sqrt(4**2 + 2**2 - 2 * 4 * 2 * 0.5):.3f} = 4 sin 60 = {4 * sqrt(3) / 2:.3f}")

title("Two waits, each evenly one of 0, 1/10, ..., 1 (exact): their sum and difference")
steps = [F(k, 10) for k in range(11)]
runs = [(a + b, a - b, F(1, 121)) for a, b in product(steps, steps)]
s, d, p = zip(*runs)
print("Cov(sum, difference) =", mean([x * y for x, y in zip(s, d)], p) - mean(s, p) * mean(d, p))
print("average size of the difference:", float(mean([abs(y) for y in d], p)))
top = [abs(y) for x, y in zip(s, d) if x >= F(3, 2)]
print("the same where the sum is 3/2 or more:", float(sum(top) / len(top)))
print("continuous: Cov = Var(A) - Var(B) = 1/12 - 1/12 = 0; if the sum is t > 1, |A - B| is at most 2 - t")

title("Proof by table (exact, random small tables): total variance and the best guess")
rng = np.random.default_rng(1)
for _ in range(200):
    w = rng.integers(0, 9, (4, 5))
    w[:, 0] += 1
    total = int(w.sum())
    y = [int(v) for v in rng.integers(-9, 10, 5)]
    px = [F(int(row.sum()), total) for row in w]
    m = [sum(F(int(c)) * v for c, v in zip(row, y)) / int(row.sum()) for row in w]
    mu = mean(m, px)
    joint = [(i, j, F(int(w[i, j]), total)) for i in range(4) for j in range(5)]
    assert mu == sum(q * y[j] for _, j, q in joint)
    var = sum(q * (y[j] - mu) ** 2 for _, j, q in joint)
    left = sum(q * (y[j] - m[i]) ** 2 for i, j, q in joint)
    assert var == left + mean([(v - mu) ** 2 for v in m], px)
    g = [F(int(v), 3) for v in rng.integers(-20, 20, 4)]
    assert sum(q * (y[j] - g[i]) ** 2 for i, j, q in joint) == left + mean([(a - b) ** 2 for a, b in zip(m, g)], px)
print("200 tables: total expectation, total variance, and the cost of any other guess all hold exactly")

title("Equal correlation r between n values (exact)")
r = F(1, 4)
print("r = 1/4: standard deviation of the average, in units of one value's")
for n in (1, 4, 10, 100, 10_000):
    print(f"  n = {n:6d}  {sqrt(r + (1 - r) / n):.3f}   uncorrelated {1 / sqrt(n):.3f}")

title("Timings on a busy machine (recorded once, see timings.json)")
t = json.loads((HERE / "timings.json").read_text())
a, b = np.array(t["a"]), np.array(t["b"])
n = len(a)
print(f"{n} pairs, {t['measured_utc']}, {t['cpus']} CPUs, load {t['load_before'][0]} before and {t['load_after'][0]} after")
print(f"A: mean {a.mean():.2f} ms, sd {a.std():.2f}.  B: mean {b.mean():.2f}, sd {b.std():.2f}")
print("sd of the average of k runs in a row, and what sigma / sqrt(k) would be")
for k in (1, 4, 10, 25, 100):
    print(f"  k = {k:3d}  {a[: n // k * k].reshape(-1, k).mean(1).std():.2f}   {a.std() / sqrt(k):.2f}   ({n // k} averages)")
corr = np.corrcoef(a, b)[0, 1]
diff = a - b
print(f"correlation of A and B in a pair {corr:.2f}")
print(f"mean of A - B {diff.mean():.3f} ms = {100 * diff.mean() / a.mean():.1f}% of A; B hashes 2% fewer bytes")
print(f"sd of A - B in pairs {diff.std():.2f}, if A and B had been independent {sqrt(a.var() + b.var()):.2f}")
paired, apart = diff.std() / sqrt(n), sqrt((a.var() + b.var()) / n)
print(f"standard error from pairs {paired:.3f}, as if from 2 x {n} independent runs {apart:.3f}, {(apart / paired) ** 2:.1f} times as many runs for the same")
blocks = diff.reshape(-1, 50).mean(1)
print(f"check that the differences don't drift: standard error from {len(blocks)} averages of 50 pairs {blocks.std(ddof=1) / sqrt(len(blocks)):.3f}")
blocks = a.reshape(-1, 50).mean(1)
print(f"the same for A alone: {blocks.std(ddof=1) / sqrt(len(blocks)):.3f}, against {a.std() / sqrt(n):.3f} by sigma / sqrt(n)")

title("A queue with a 5% faster server, fresh and shared random numbers (simulated)")
RUNS, REQUESTS, LOAD = 20_000, 1_000, 0.8
rng = np.random.default_rng(312)


def draw():
    # Waiting times don't change if gaps and work are scaled alike: gap 1, work 0.8.
    return rng.exponential(1, (RUNS, REQUESTS)).astype("f4"), rng.exponential(LOAD, (RUNS, REQUESTS)).astype("f4")


def average_wait(gap, work):
    wait, total = np.zeros(RUNS), np.zeros(RUNS)
    for k in range(REQUESTS):
        total += wait
        wait = np.maximum(0, wait + work[:, k] - (gap[:, k + 1] if k + 1 < REQUESTS else 0))
    return total / REQUESTS / LOAD


first, second = draw(), draw()
slow = average_wait(*first)
same = average_wait(first[0], first[1] / 1.05)
fresh = average_wait(second[0], second[1] / 1.05)
print("one run = the first 1,000 requests after an empty start, load 80%, waits in units of the average service time")
print(f"average wait {slow.mean():.3f} (se {slow.std() / sqrt(RUNS):.3f}); with the faster server {same.mean():.3f}")
for name, other in (("fresh", fresh), ("shared", same)):
    gap = slow - other
    print(f"{name:6s}: saves {gap.mean():.3f} (se {gap.std() / sqrt(RUNS):.3f}), sd of one comparison {gap.std():.3f}, correlation {np.corrcoef(slow, other)[0, 1]:+.3f}, wrong sign in {100 * (gap <= 0).mean():.1f}%")
print(f"runs needed, fresh against shared: {(slow - fresh).var() / (slow - same).var():.0f} times as many")

title("Fathers and sons, Galton's notebook")
heights = json.loads((HERE / "fathers-and-sons.json").read_text())
x, y = np.array(heights["father"]), np.array(heights["son"])
r = np.corrcoef(x, y)[0, 1]
print(f"{len(x)} sons. fathers: mean {x.mean():.2f} in, sd {x.std():.2f}. sons: mean {y.mean():.2f}, sd {y.std():.2f}. r = {r:.3f}, {degrees(acos(r)):.0f} degrees")
print(f"best line: {r * y.std() / x.std():.3f} in of son per inch of father; the other way {r * x.std() / y.std():.3f}")
print(f"line leaves sd {y.std() * sqrt(1 - r * r):.3f}, shadow {r * y.std():.3f}, r^2 = {r * r:.3f}, sqrt(1 - r^2) = {sqrt(1 - r * r):.2f}; for r = 0.7 {sqrt(1 - 0.49):.2f}")
near = np.clip(np.floor(x + 0.5), 64, 74)  # 64 or less, 65, ..., 73, 74 or more
m = np.zeros_like(y)
print("fathers to the nearest inch, 64 or less and 74 or more together: how many sons, their average height")
for v in np.unique(near):
    k = near == v
    m[k] = y[k].mean()
    print(f"  {v:.0f}  {k.sum():3d}  {y[k].mean():.2f}")
print(f"sons' variance {y.var():.3f} = {np.mean((y - m) ** 2):.3f} within the groups + {m.var():.3f} between them")
print(f"as lengths {y.std():.2f}, {sqrt(np.mean((y - m) ** 2)):.2f}, {m.std():.2f}")
for name, u, v in (("fathers", x, y), ("sons", y, x)):
    k = u >= u.mean() + 3
    print(f"{name} 3 in or more over their average: {k.sum()}, over by {u[k].mean() - u.mean():.2f}; their {'sons' if u is x else 'fathers'} by {v[k].mean() - v.mean():.2f}")
    k = u <= u.mean() - 3
    print(f"{name} 3 in or more under: {k.sum()}, under by {u.mean() - u[k].mean():.2f}; the others by {v.mean() - v[k].mean():.2f}")
