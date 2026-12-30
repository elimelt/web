"""Every number of the central limit theorem note that isn't from a source.

    python3 check.py > check.txt        (about half a minute; writes shapes.json too)

Exact unless a line says "simulated"; those give their standard error.
"""
import json
from fractions import Fraction
from math import comb, erf, exp, gcd, log, pi, sqrt

import mpmath as mp
import numpy as np
from scipy import optimize, stats

Phi = lambda x: (1 + erf(x / sqrt(2))) / 2
phi = lambda x: exp(-x * x / 2) / sqrt(2 * pi)


def head(s):
    print(f"\n== {s}")


head("The normal distribution")
for z in (1, 1.96, 2, 3):
    print(f"within {z} sd: {2 * Phi(z) - 1:.4%}   above +{z}: {1 - Phi(z):.4%}")
print(f"400 calls of 20 ms, sd 15: total sd {15 * 20} ms; above 8.6 s: {1 - Phi(2):.4f}")

head("Shapes of the first figure: sums of whole-number draws, by exact fractions")
SHAPES = {
    "two humps": [2, 9, 16, 11, 4, 1, 0, 1, 3, 6, 4, 1],
    "coin": [0, 0, 0, 15, 0, 0, 0, 0, 15, 0, 0, 0],
    "rare": [20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
    "slope": [1, 2, 3, 5, 6, 8, 9, 11, 13, 15, 17, 20],
}


def power(p, n):
    """n-th power of a polynomial with whole coefficients (repeated products, no rounding)."""
    out = [1]
    for _ in range(n):
        new = [0] * (len(out) + len(p) - 1)
        for i, a in enumerate(out):
            if a:
                for j, b in enumerate(p):
                    new[i + j] += a * b
        out = new
    return out


def gap(shape, n):
    """Largest difference of area left of a line, bars (as wide as the spacing) against the normal curve."""
    total = sum(shape)
    first = next(i for i, w in enumerate(shape) if w)
    step = 0
    for i, w in enumerate(shape):
        if w:
            step = gcd(step, i - first)
    q = [shape[first + i * step] for i in range((len(shape) - 1 - first) // step + 1)]
    mean = Fraction(sum(i * w for i, w in enumerate(q)), total)
    var = Fraction(sum(i * i * w for i, w in enumerate(q)), total) - mean**2
    sd = sqrt(n * var)
    worst, left = 0.0, 0
    coeff = power(q, n)
    whole = total**n
    edges = [Phi((float(-Fraction(1, 2) - n * mean)) / sd)]
    worst = edges[0]
    for k, c in enumerate(coeff):
        a = (k - 0.5 - float(n * mean)) / sd
        b = (k + 0.5 - float(n * mean)) / sd
        F0 = left / whole
        left += c
        F1 = left / whole
        worst = max(worst, abs(F1 - Phi(b)))
        # Inside a bar the area grows in a straight line; the curve can be furthest off where its height equals the bar's.
        slope = (F1 - F0) / (b - a)
        if 0 < slope < phi(0):
            z = sqrt(-2 * log(slope * sqrt(2 * pi)))
            for x in (-z, z):
                if a < x < b:
                    worst = max(worst, abs(F0 + slope * (x - a) - Phi(x)))
    return worst


NS = [1, 2, 4, 16, 64]
ref = {}
for name, shape in SHAPES.items():
    g = [gap(shape, n) for n in NS]
    ref[name] = {"shape": shape, "gaps": dict(zip(map(str, NS), g))}
    print(f"{name:10s} {shape}  " + "  ".join(f"n={n}: {x:.4f}" for n, x in zip(NS, g)))


def binom_gap(n, p):
    k = np.arange(-1, n + 1)
    s = sqrt(n * p * (1 - p))
    return np.abs(stats.binom.cdf(k, n, p) - stats.norm.cdf((k + 0.5 - n * p) / s)).max()


print("rare shape, 1 in 21: first n (from 64) with a gap below 2%, at bar edges:",
      next(n for n in range(64, 20000) if binom_gap(n, 1 / 21) < 0.02),
      " below 1%:", next(n for n in range(64, 20000) if binom_gap(n, 1 / 21) < 0.01))
print("the coin: n=1..64 gap at bar edges", [round(binom_gap(n, .5), 5) for n in (1, 2, 4, 16, 64)])
json.dump(ref, open("shapes.json", "w"), indent=1)

head("100 fair flips")
F = Fraction(sum(comb(100, k) for k in range(51)), 2**100)
print(f"at most 50 heads: exact {float(F):.5f}; normal at 50: {Phi(0):.5f}; at 50.5: {Phi(0.1):.5f}")
print(f"exactly 50: {comb(100, 50) / 2**100:.5f}, sqrt(2/(pi n)) = {sqrt(2 / pi / 100):.5f}")
sup = max(max(abs(stats.binom.cdf(k, 100, .5) - Phi((k - 50) / 5)), abs(stats.binom.cdf(k - 1, 100, .5) - Phi((k - 50) / 5))) for k in range(101))
print(f"largest error without the half: {sup:.5f}; bound 0.56 b with b = 1/sqrt(n) = 0.1: {0.56 * .1:.3f}")
print(f"half the jump times sqrt(n): {sqrt(2 / pi) / 2:.4f};  Esseen's lower bound (3+sqrt 10)/(6 sqrt(2 pi)) = {(3 + sqrt(10)) / (6 * sqrt(2 * pi)):.4f}")

head("The proof's constants")
print(f"E|G|^3 = 2 sqrt(2/pi) = {2 * sqrt(2 / pi):.4f}; (1 + that)/6 = {(1 + 2 * sqrt(2 / pi)) / 6:.4f}")
u = np.linspace(0, 1, 100001)
ramp = np.polynomial.Polynomial([0, 0, 0, 0, 35, -84, 70, -20])
print(f"ramp 35u^4-84u^5+70u^6-20u^7: largest second derivative {abs(ramp.deriv(2)(u)).max():.3f}, third {abs(ramp.deriv(3)(u)).max():.2f}; monotone: {(ramp.deriv()(u) >= -1e-9).all()}")
M = abs(ramp.deriv(3)(u)).max()
c = (1 + 2 * sqrt(2 / pi)) / 6 * M
d = (3 * c * sqrt(2 * pi)) ** 0.25
print(f"error <= d/sqrt(2 pi) + {c:.1f} b/d^3, least at d = {d:.2f} b^(1/4): {d / sqrt(2 * pi) + c / d**3:.2f} b^(1/4)")
# The exchange itself, by quadrature: parts +-1/sqrt n, h = cos (|h'''| <= 1).
for n in (4, 16, 64):
    x = 1 / sqrt(n)
    # E cos of a sum of independent symmetric parts is the product of the parts' averages.
    stages = [np.cos(x) ** (n - k) * exp(-x * x / 2) ** k for k in range(n + 1)]
    print(f"h = cos, {n} coin parts: E h(S) = {stages[0]:.6f}, E h(Z) = {stages[-1]:.6f}, largest single swap {max(abs(np.diff(stages))):.2e}, bound for all {0.4327 * x:.4f}")

head("Skew: 30 waiting times (exponential), total standardized")


def expo(n, x):
    """P[S <= x] and the two approximations, S the standardized sum of n exponentials."""
    exact = stats.gamma.cdf(n + x * sqrt(n), n)
    k = 2 / sqrt(n)
    return exact, Phi(x), Phi(x) + k / 6 * (1 - x * x) * phi(x)


for n in (30, 123 * 4):
    lo, hi = expo(n, -1.96), expo(n, 1.96)
    print(f"n={n}: skewness {2 / sqrt(n):.3f}; below -1.96: exact {lo[0]:.4f} normal {lo[1]:.4f} corrected {lo[2]:.4f};  above: exact {1 - hi[0]:.4f} normal {1 - hi[1]:.4f} corrected {1 - hi[2]:.4f}")
t = (1.96**2 - 1) * phi(1.96) / 6
print(f"skew term at 1.96: {t:.4f} kappa;  2.5% good to 0.25 points needs n >= {(t / .0025)**2:.0f} skew^2, to 0.5 points {(t / .005)**2:.0f} skew^2")
rng = np.random.default_rng(1)


def t_tails(n, runs, batch):
    lo = hi = 0
    for _ in range(runs // batch):
        x = rng.exponential(size=(batch, n))
        z = (x.mean(1) - 1) / (x.std(1, ddof=1) / sqrt(n))
        lo += (z < -1.96).sum()
        hi += (z > 1.96).sum()
    return lo / runs, hi / runs


for n, runs, batch in ((30, 1_000_000, 50_000), (355 * 4, 200_000, 5_000)):
    lo, hi = t_tails(n, runs, batch)
    print(f"simulated, sd estimated from the same {n} waits, {runs} runs: interval wholly below the mean {lo:.4f} (se {sqrt(lo * (1 - lo) / runs):.4f}), wholly above {hi:.4f} (se {sqrt(hi * (1 - hi) / runs):.4f})")

head("The pager: 1,000 requests at 5%, 100 failures or more")
s = sqrt(47.5)
ex = stats.binom.sf(99, 1000, .05)
print(f"sd {s:.3f}; exact {ex:.2e}; normal at 100 {stats.norm.sf(50 / s):.2e} ({ex / stats.norm.sf(50 / s):.0f} times too small); at 99.5 {stats.norm.sf(49.5 / s):.2e} ({ex / stats.norm.sf(49.5 / s):.0f} times)")
b = .95 / s
sup = max(max(abs(stats.binom.cdf(k, 1000, .05) - Phi((k - 50) / s)), abs(stats.binom.cdf(k - 1, 1000, .05) - Phi((k - 50) / s))) for k in range(1001))
print(f"b = {b:.3f}, bound 0.56 b = {0.56 * b:.3f}; true largest error {sup:.4f}, {binom_gap(1000, .05):.4f} at half counts")

head("Heavy tails: 1,000 Pareto parts, P[X > x] = x^-a for x > 1")
runs = 20_000
for name, a in (("exponential", None), ("3", 3), ("1.5", 1.5), ("0.69", .69)):
    share = []
    for _ in range(runs // 1000):
        U = 1 - rng.random((1000, 1000))
        x = -np.log(U) if a is None else U ** (-1 / a)
        share.append(x.max(1) / x.sum(1))
    share = np.concatenate(share)
    print(f"simulated, {name}: largest part is {np.median(share):.4f} of the sum (median), mean {share.mean():.4f} (se {share.std() / sqrt(runs):.4f}), 5% to 95%: {np.quantile(share, .05):.4f} to {np.quantile(share, .95):.4f}")
for n, runs in ((100, 20_000), (10_000, 4_000)):
    share = np.concatenate([(lambda x: x.max(1) / x.sum(1))((1 - rng.random((200, n))) ** (-1 / .69)) for _ in range(runs // 200)])
    print(f"simulated, 0.69 with {n} parts: largest part is {np.median(share):.3f} of the sum (median of {runs})")
for a in (1.5, .69):
    print(f"a = {a}: chance that the largest of n beats 3 sqrt(n): " + ", ".join(f"n=10^{e}: {1 - (1 - (3 * 10 ** (e / 2)) ** -a) ** (10 ** e):.3f}" for e in (2, 4, 6, 8, 10)))

head("Cauchy")
for tt in (0.5, 1, 2):
    v = 2 * mp.quadosc(lambda x: mp.cos(tt * x) / (mp.pi * (1 + x * x)), [0, mp.inf], omega=tt)
    print(f"E cos({tt} X) = {mp.nstr(v, 10)}, e^-{tt} = {exp(-tt):.10f}")
# (X+Y)/2 has the density of X: exact convolution by quadrature.
f = lambda x: 1 / (mp.pi * (1 + x * x))
for x in (0, 1, 3):
    v = mp.quad(lambda y: 2 * f(y) * f(2 * x - y), [-mp.inf, 0, x, 2 * x, mp.inf] if x else [-mp.inf, 0, mp.inf])
    print(f"density of (X+Y)/2 at {x}: {mp.nstr(v, 10)}, of X: {mp.nstr(f(x), 10)}")
print(f"P[|Cauchy| > 10] = {2 * stats.cauchy.sf(10):.4f}")

head("Polls")
n = 1
while 1.96 * sqrt(.25 / n) > .03:
    n += 1
print(f"1.96 sqrt(1/(4n)) <= 0.03 from n = {n}; for 0.015 from {int(np.ceil(1.96**2 * .25 / .015**2))}; Hoeffding: {int(np.ceil(log(40) / 2 / .03**2))}")


def coverage(n, p):
    k = np.arange(n + 1)
    q = k / n
    half = 1.96 * np.sqrt(q * (1 - q) / n)
    return stats.binom.pmf(k, n, p)[(q - half <= p) & (p <= q + half)].sum()


for n, p in ((1068, .5), (1068, .4), (1068, .52), (200, .01), (300, .01), (1000, .001)):
    print(f"interval p^ +- 1.96 sqrt(p^(1-p^)/n), n={n}, p={p}: covers p with probability {coverage(n, p):.4f}; no success at all: {(1 - p)**n:.4f}")
sd1 = 100 * sqrt(.25 / 1068)
sb = 2 * sqrt(pi / 2)
print(f"sampling sd of one poll of 1,068: {sd1:.2f} points; a normal shared error of 2 points on average has sd {sb:.2f}")
for m in (1, 10, 100):
    r = sqrt(sd1**2 / m + sb**2)
    print(f"average of {m} polls: sampling alone {sd1 / sqrt(m):.2f}, with the shared error {r:.2f}; 1.96 sampling sd covers {2 * Phi(1.96 * sd1 / sqrt(m) / r) - 1:.3f}")
