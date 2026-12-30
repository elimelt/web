"""Every number on the page that a computer had to work out.

    python3 checks.py > checks.txt

Exact where it says so. fathers-and-sons.json holds the 481 sons in Galton's
notebook, from the GaltonFamilies table of the R package HistData, with the
number of each son's family.
timings.json was recorded once by timings.py.
"""
import json
from fractions import Fraction as F
from itertools import product
from math import acos, cos, degrees, radians, sqrt
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent


def title(text):
    print(f"\n# {text}")


def mean(values, chances):
    return sum(v * p for v, p in zip(values, chances))


title("Sides of 3 and 4 (exact)")
for angle in (0, 60, 75, 90, 112, 140, 180):
    r = np.cos(np.radians(angle))
    print(f"{angle:4d} degrees  r = {r:+.3f}  sum {sqrt(25 + 24 * r):.2f}  difference {sqrt(25 - 24 * r):.2f}")
print(f"the sum is 4 at r = -3/8, {degrees(acos(-3 / 8)):.1f} degrees")
r = cos(radians(75))
print(f"at 75 degrees: all of X leaves {sqrt(25 - 24 * r):.2f}, the right amount is c = {4 * r / 3:.3f} and leaves {4 * sqrt(1 - r * r):.2f}, 1 ms of X {sqrt(17 - 8 * r):.2f}")
print(f"all of X helps only if r > 3/8, below {degrees(acos(3 / 8)):.1f} degrees")
rng = np.random.default_rng(0)
sample = [np.corrcoef(rng.normal(size=(2, 150)))[0, 1] for _ in range(20_000)]
print(f"150 drawn pairs with r = 0: their own correlation has standard deviation {np.std(sample):.3f} (simulated)")

title("Two waits, each evenly one of 0, 1/10, ..., 1 (exact): their sum and difference")
steps = [F(k, 10) for k in range(11)]
runs = [(a + b, a - b, F(1, 121)) for a, b in product(steps, steps)]
s, d, p = zip(*runs)
print("Cov(sum, difference) =", mean([x * y for x, y in zip(s, d)], p) - mean(s, p) * mean(d, p))
print("average size of the difference:", float(mean([abs(y) for y in d], p)))
top = [abs(y) for x, y in zip(s, d) if x >= F(3, 2)]
print("the same where the sum is 3/2 or more:", float(sum(top) / len(top)))
print("X one of -2..2, evenly: Cov(X, X^2) =", mean([F(x) ** 3 for x in range(-2, 3)], [F(1, 5)] * 5))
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
n = 7
C = [[F(1) if i == j else r for j in range(n)] for i in range(n)]
average = sum(map(sum, C)) / n**2
assert average == r + (1 - r) / n
print(f"n = {n}: expected squares around the own average, over n - 1: {(n - n * average) / (n - 1)} = 1 - r")

title("Timings on a busy machine (recorded once, see timings.json)")
t = json.loads((HERE / "timings.json").read_text())
a, b = np.array(t["a"]), np.array(t["b"])
n = len(a)
print(f"{n} pairs, {t['measured_utc']}, {t['cpus']} CPUs, load {t['load_before'][0]} before and {t['load_after'][0]} after")
print(f"A: mean {a.mean():.2f} ms, sd {a.std():.2f}.  B: mean {b.mean():.2f}, sd {b.std():.2f}")
print("stretches of 100 runs: average, and the usual error bar from their own spread")
stretch = a.reshape(8, 100)
usual = stretch.std(1, ddof=1) / 10
for k in range(8):
    print(f"  stretch {k + 1}  {stretch[k].mean():.2f}  error bar {usual[k]:.2f}")
print(f"error bars: median {np.median(usual):.2f}. The averages vary by {stretch.mean(1).std():.2f} around {a.mean():.2f}, with n - 1 {stretch.mean(1).std(ddof=1):.2f}")
print(f"within two error bars of the overall average: {(abs(stretch.mean(1) - a.mean()) < 2 * usual).sum()} of 8")
error = a - a.mean()
print("correlation of runs so many places apart: " + ", ".join(f"{k}: {(error[:-k] * error[k:]).mean() / a.var():.2f}" for k in (1, 10, 100)))
corr = np.corrcoef(a, b)[0, 1]
diff = a - b
print(f"correlation of A and B in a pair {corr:.2f}")
print(f"mean of A - B {diff.mean():.3f} ms = {100 * diff.mean() / a.mean():.1f}% of A; B hashes 2% fewer bytes")
print(f"sd of A - B in pairs {diff.std():.2f}, if A and B had been independent {sqrt(a.var() + b.var()):.2f}")
paired, apart = diff.std() / sqrt(n), sqrt((a.var() + b.var()) / n)
print(f"standard error from pairs {paired:.3f}, as if from 2 x {n} independent runs {apart:.3f}, {(apart / paired) ** 2:.1f} times as many runs for the same")
print("standard error from the averages of stretches of k runs: A - B, and A alone")
for k in (10, 25, 50, 80, 100):
    one = [v.reshape(-1, k).mean(1).std(ddof=1) / sqrt(n // k) for v in (diff, a)]
    print(f"  k = {k:3d}  {one[0]:.2f}  {one[1]:.2f}")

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

family = np.array(heights["family"])
print(f"{len(set(family))} fathers. The sons with a father 3 in or more over the average: {(x >= x.mean() + 3).sum()}, of {len(set(family[x >= x.mean() + 3]))} fathers")
groups, straight = np.zeros_like(y), np.zeros_like(y)
for f in set(family):
    own = family == f
    slope, start = np.polyfit(x[~own], y[~own], 1)
    straight[own] = y[own] - start - slope * x[own]
    groups[own] = y[own] - y[~own & (near == near[own][0])].mean()
print(f"each son guessed from the other families: error {sqrt(np.mean(groups**2)):.2f} by group averages, {sqrt(np.mean(straight**2)):.2f} by the best line")
print(f"Galton's fractions in standard deviations, if the average of two parents varies 1/sqrt(2) as much: {2 / 3 / sqrt(2):.2f} and {sqrt(2) / 3:.2f}")

title("A running total after 100 and after 200 steps (exact)")
print(f"Cov = Var(first) = 100, so r = 100 / sqrt(100 * 200) = {100 / sqrt(20_000):.2f}, slope Cov / Var = {100 / 100:.0f}, spread {sqrt(2):.2f} times as large")

title("The top tenth, picked once (exact): the same values both times, dealt out again at random")
rng = np.random.default_rng(4)
back = 0
for _ in range(2_000):
    first = rng.integers(-50, 51, 100)
    second = rng.permutation(first)
    picked = np.argsort(first)[-10:]
    assert second[picked].sum() <= first[picked].sum()
    back += second[picked].sum() < first[picked].sum()
print(f"2000 trials: the picked tenth never averages more the second time, and averages less in {back}")
x = [F(1), F(-1)] + [F(0)] * 8
y = [F(3)] + [F(-1, 3)] * 9
a = sqrt(5)
print(f"equal spread alone isn't enough. Ten runs, X = +-{a:.2f} in two of them, Y = 3 in the first and -1/3 in the rest:")
print(f"  variances {5 * sum(v * v for v in x) / 10} and {sum(v * v for v in y) / 10}, r = {a * float(sum(u * v for u, v in zip(x, y))) / 10:.3f}; where X is highest, {a:.2f}, Y is 3")
