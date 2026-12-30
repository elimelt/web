"""Every number on the page that digits.py doesn't give. python3 checks.py > checks.txt"""
import math, random
import numpy as np
import sympy as sp
from scipy import integrate, optimize, stats

import disc

rng = np.random.default_rng(312)
N = 1_000_000


def line(what, exact, got=None, se=None):
    print(f"{what:<66} {exact:<22.10g}" + ("" if got is None else f" simulated {got:.5f} (standard error {se:.5f})"))


def share(what, exact, hits):
    p = float(np.mean(hits))
    assert abs(p - exact) < 4.5 * math.sqrt(exact * (1 - exact) / len(hits)), (what, p, exact)
    line(what, exact, p, math.sqrt(p * (1 - p) / len(hits)))


def mean(what, exact, x):
    m, se = float(np.mean(x)), float(np.std(x) / math.sqrt(len(x)))
    assert abs(m - exact) < 4.5 * se, (what, m, exact, se)
    line(what, exact, m, se)


print("== The disc, with the printed functions")
random.seed(312)
for f, F in ((disc.in_disc, lambda r: r), (disc.evenly_in_disc, lambda r: r * r)):
    r = np.array([math.hypot(*f()) for _ in range(200_000)])
    print(f"{f.__name__}: Kolmogorov-Smirnov p = {stats.kstest(r, F).pvalue:.3f}")
    share("  share in the inner tenth of the radius", F(0.1), r < 0.1)
    share("  share in the outer tenth of the radius", 1 - F(0.9), r > 0.9)
    mean("  mean distance from the centre", 0.5 if F(0.5) == 0.5 else 2 / 3, r)
line("area of the outer ring over area of the inner circle", (1 - 0.9**2) / 0.1**2)
line("a square's corners cut off leave pi/4", math.pi / 4)
line("the same for a ball in 10 dimensions", math.pi**5 / math.gamma(6) / 2**10)
u, v = rng.random((2, N))
print(f"max of two uniform numbers against r^2: p = {stats.kstest(np.maximum(u, v)[:200000], lambda r: r * r).pvalue:.3f}")

print("\n== Table of samplers: Kolmogorov-Smirnov p-values, 200,000 draws each")
u = rng.random(200_000)
print("ball, cube root:         ", round(stats.kstest(np.cbrt(u), lambda r: r**3).pvalue, 3))
g = rng.standard_normal((3, N)); lat = np.arcsin(g[2] / np.linalg.norm(g, axis=0))
print("globe, latitudes of points made from three normals, against (1 + sin)/2:", round(stats.kstest(lat, lambda a: (1 + np.sin(a)) / 2).pvalue, 3))
print("wait, -ln(1-u)/rate:     ", round(stats.kstest(-np.log(1 - u) / 3, stats.expon(scale=1 / 3).cdf).pvalue, 3))
line("evenly drawn latitudes: share within 10 degrees of a pole", 20 / 180)
line("the globe's true share there", 1 - math.sin(math.radians(80)))
line("  how many times too many", (20 / 180) / (1 - math.sin(math.radians(80))))

print("\n== One wait, two axes")
w = rng.exponential(size=N)
print("density of ln T is t e^-t: p =", round(stats.kstest(np.log(w[:200000]), lambda y: 1 - np.exp(-np.exp(y))).pvalue, 3))
x = 2 * rng.random(N) - 1
print("X even on (-1, 1), density of X^2 is 1/(2 sqrt y): p =", round(stats.kstest(x[:200000]**2, np.sqrt).pvalue, 3))
heads = [sum(math.comb(20, j) for j in range(h, 21)) / 2**20 for h in range(21)]
print(f"one-sided test on 20 tosses: chance of p <= 0.05 for a fair coin = {max(q for q in heads if q <= 0.05):.4f}")
t = sp.symbols("t", positive=True)
print("peak of t e^-t at t =", sp.solve(sp.diff(t * sp.exp(-t), t), t))
print("median of the wait ln 2 =", round(math.log(2), 4), " mean of ln T =", round(float(integrate.quad(lambda x: math.log(x) * math.exp(-x), 0, np.inf)[0]), 5),
      " so exp(mean of ln T) =", round(math.exp(-0.5772156649), 4))

print("\n== Normal")
c = 1 / math.sqrt(2 * math.pi)
line("integral of exp(-x^2/2)/sqrt(2 pi)", integrate.quad(lambda x: c * math.exp(-x * x / 2), -np.inf, np.inf)[0])
z = np.array([disc.two_normals() for _ in range(200_000)])
print(f"two_normals: p = {stats.kstest(z[:, 0], 'norm').pvalue:.3f} and {stats.kstest(z[:, 1], 'norm').pvalue:.3f}, correlation {np.corrcoef(z.T)[0, 1]:.4f}, "
      f"correlation of squares {np.corrcoef((z**2).T)[0, 1]:.4f} (standard error {1 / math.sqrt(200_000):.4f})")
mean("mean of X^2 + Y^2", 2, (z**2).sum(1))
line("1 - random() is at least 2^-53, so no radius is above", math.sqrt(2 * 53 * math.log(2)))
line("  chance that a true normal is further out, both sides", 2 * stats.norm.sf(math.sqrt(2 * 53 * math.log(2))))
line("with 32-bit uniform numbers, no radius above", math.sqrt(2 * 32 * math.log(2)))
line("  chance that a true normal is further out, both sides", 2 * stats.norm.sf(math.sqrt(2 * 32 * math.log(2))))
x = 3 * rng.standard_normal(N) + 4 * rng.standard_normal(N)
print(f"3X + 4Y against 5 times a normal: p = {stats.kstest(x[:200000] / 5, 'norm').pvalue:.3f}")

x, y = rng.standard_normal((2, N))
s, d = x + y, x - y
print("sum and difference of two independent standard normals, over sqrt 2: p =", *(round(stats.kstest(v[:200000] / math.sqrt(2), 'norm').pvalue, 3) for v in (s, d)))
share("  chance that both are above 1, against the product", stats.norm.sf(1 / math.sqrt(2))**2, (s > 1) & (d > 1))
share("  chance that both are more than 3 from 0", (2 * stats.norm.sf(3 / math.sqrt(2)))**2, (np.abs(s) > 3) & (np.abs(d) > 3))
x, y = rng.random((2, N)) - 0.5
print("  the same for two uniform numbers: product", round(float(np.mean(np.abs(x + y) > 0.6) * np.mean(np.abs(x - y) > 0.6)), 4), " but together", float(np.mean((np.abs(x + y) > 0.6) & (np.abs(x - y) > 0.6))))

print("\n== Bertrand's chords: longer than the side of the triangle, sqrt 3")
a = 2 * math.pi * rng.random((2, N))
share("two random points on the circle", 1 / 3, 2 * np.abs(np.sin((a[0] - a[1]) / 2)) > math.sqrt(3))
d = rng.random(N)
share("random distance along a random radius", 1 / 2, 2 * np.sqrt(1 - d * d) > math.sqrt(3))
xy = 2 * rng.random((2, 2 * N)) - 1
d = np.hypot(*xy); d = d[d <= 1]
share("midpoint anywhere in the disc", 1 / 4, 2 * np.sqrt(1 - d * d) > math.sqrt(3))
share("  points kept from the square", math.pi / 4, np.hypot(*xy) <= 1)
s, D = sp.symbols("s D", positive=True)
dens = 2 / (sp.pi * sp.sqrt(1 - D**2))
print("density of the distance for two points, 2/(pi sqrt(1-d^2)): total", sp.integrate(dens, (D, 0, 1)), " below 1/2:", sp.integrate(dens, (D, 0, sp.Rational(1, 2))))
# A long line lands with a random direction and a random distance from the middle of a floor. The circle lies off the middle.
th, off = math.pi * rng.random(4 * N), 20 * rng.random(4 * N) - 10
d = np.abs(off - (3 * np.cos(th) + 2 * np.sin(th))); d = d[d <= 1]
share("long line on a floor, circle anywhere on it", 1 / 2, d < 0.5)

print("\n== A step size between 0.0001 and 0.1")
line("drawn evenly: share above 0.01", (0.1 - 0.01) / (0.1 - 0.0001))
line("drawn evenly in its logarithm", 1 / 3)
line("random bits as a double: share of the finite ones below 1 in size", 1023 / 2047)
bits = rng.integers(0, 2**64, N, dtype=np.uint64).view(np.float64)
share("  the same", 1023 / 2047, np.abs(bits[np.isfinite(bits)]) < 1)

print("\n== Equal to within what: two waits with mean 1")
def near(where):  # mean of X given that Y lies between the two ends
    lo, hi = where
    area = lambda f: sum(integrate.quad(f, a, b, epsabs=1e-15, epsrel=1e-11)[0] for a, b in zip((0, .001, .01, .1, 1, 5), (.001, .01, .1, 1, 5, 40)))
    weight = lambda x: math.exp(-x) * (math.exp(-lo(x)) - math.exp(-hi(x)))
    return area(lambda x: x * weight(x)) / area(weight)
for e in (0.15, 0.1, 0.01, 0.001):
    print(f"  mean of X given |X - Y| < {e}: {near((lambda x: max(0, x - e), lambda x: x + e)):.5f}    given |Y/X - 1| < {e}: {near((lambda x: x * (1 - e), lambda x: x * (1 + e))):.5f}")
x, y = rng.exponential(size=(2, 4 * N))
near_abs, near_rel = np.abs(x - y) < 0.01, np.abs(y / x - 1) < 0.01
mean("absolute, 0.01, limit 1/2", near((lambda x: max(0, x - .01), lambda x: x + .01)), x[near_abs])
mean("relative, 0.01, limit 1", near((lambda x: x * .99, lambda x: x * 1.01)), x[near_rel])
line("share of all pairs that are equal to within 0.01", 1 - math.exp(-0.01), float(near_abs.mean()), 0)
line("sum of two independent waits with mean 1/2, at x = 0.7", 4 * 0.7 * math.exp(-1.4), None)
line("  by the integral over the first of them", integrate.quad(lambda a: 2 * math.exp(-2 * a) * 2 * math.exp(-2 * (0.7 - a)), 0, 0.7)[0])
print("densities in the limit: 2e^-2x has mean", sp.integrate(t * 2 * sp.exp(-2 * t), (t, 0, sp.oo)), " 4x e^-2x has total and mean", sp.integrate(4 * t * sp.exp(-2 * t), (t, 0, sp.oo)), sp.integrate(4 * t * t * sp.exp(-2 * t), (t, 0, sp.oo)))
p = rng.standard_normal((3, 16 * N)); p /= np.linalg.norm(p, axis=0)
band = np.abs(p[1]) < 0.01                               # near the circle y = 0, a band of even width
wedge = np.abs(np.arctan(p[1] / p[0])) < 0.01             # between two meridians near the same circle
share("sphere, band: within 30 degrees of the equator", 1 / 3, np.abs(p[2][band]) < 0.5)
share("sphere, between meridians: the same", 1 / 2, np.abs(p[2][wedge]) < 0.5)

print("\n== First digits")
def fold(f, xs, reach=40):
    return sum(f(xs + k) for k in range(-reach, reach + 1))
xs, worst = np.linspace(0, 1, 401), 0.0
for _ in range(2000):  # random curves with several humps
    m, sd, wt = rng.uniform(-3, 3, 4), rng.uniform(0.15, 1.5, 4), rng.dirichlet(np.ones(4))
    f = lambda t: sum(a * stats.norm.pdf(t, b, c) for a, b, c in zip(wt, m, sd))
    rise = np.maximum(np.diff(f(np.linspace(-12, 12, 6001))), 0).sum()
    worst = max(worst, np.abs(fold(f, xs, 12) - 1).max() / rise)
print(f"  2,000 mixtures of four normals: distance of the folded density from 1 over the total rise, at most {worst:.3f} (the bound says 1)")
for sd in (0.25, 0.5, 1.0):
    worst = 0
    for m in np.linspace(0, 1, 101):
        for dgt in range(1, 10):
            k = np.arange(-12, 13)
            q = (stats.norm.cdf((k + math.log10(dgt + 1) - m) / sd) - stats.norm.cdf((k + math.log10(dgt) - m) / sd)).sum()
            worst = max(worst, abs(q / math.log10(1 + 1 / dgt) - 1))
    print(f"  log10 X normal, sd {sd} decades: hump {stats.norm.pdf(0) / sd:.2f} per decade allows {100 * stats.norm.pdf(0) / sd:.0f}% off, the worst digit and place is {100 * worst:.2f}% off")
one = [str(2**n)[0] for n in range(1000)].count("1") / 1000
print(f"  first digit 1 among 2^0 ... 2^999: {one}, log10 2 = {math.log10(2):.4f}")
