"""Every number of the central limit theorem note that isn't from a source.

    python3 check.py > check.txt        (about a minute; writes shapes.json too)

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
Phi_all = stats.norm.cdf


def head(s):
    print(f"\n== {s}")


head("The normal distribution")
for z in (1, 1.96, 2, 3):
    print(f"within {z} sd: {2 * Phi(z) - 1:.4%}   above +{z}: {1 - Phi(z):.4%}")
print(f"400 calls of 20 ms, sd 15: total sd {15 * 20} ms; above 8.6 s: {1 - Phi(2):.4f}")
for q in (500, 1000, 4000):
    extra = 15 / sqrt((1 / q) * (1 - 1 / q))
    base = 20 - extra / q
    need = int(np.ceil((8600 - 400 * base) / extra))
    print(f"the same mean and sd, but each call takes {base:.2f} ms, plus {extra:.0f} ms once in {q}: above 8.6 s with {need} or more such calls, chance {stats.binom.sf(need - 1, 400, 1 / q):.4f}; one is {extra / 300:.2f} sd of the total")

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
    """Largest error over x if Phi(x) is taken for Pr[S <= x], S the standardized sum: just before or at one of the totals."""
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
    worst, left, whole = 0.0, 0, total**n
    for k, c in enumerate(power(q, n)):
        area = Phi(float(k - n * mean) / sd)
        before, left = left, left + c
        worst = max(worst, abs(before / whole - area), abs(left / whole - area))
    return worst


NS = [1, 2, 4, 16, 64]
ref = {}
for name, shape in SHAPES.items():
    g = [gap(shape, n) for n in NS]
    ref[name] = {"shape": shape, "gaps": dict(zip(map(str, NS), g))}
    print(f"{name:10s} {shape}  " + "  ".join(f"n={n}: {x:.4f}" for n, x in zip(NS, g)))


def binom_error(n, p, approx=Phi_all, shift=0.0):
    """Largest error over x of an approximation to Pr[count <= x]; with shift 0.5 it is read half a step further on, at whole counts only."""
    k = np.arange(n + 1)
    s = sqrt(n * p * (1 - p))
    F = stats.binom.cdf(k, n, p)
    a = approx((k + shift - n * p) / s)
    err = np.abs(F - a).max()
    return err if shift else max(err, np.abs(np.r_[0, F[:-1]] - a).max())


bad = [n for n in (*range(64, 14000, 100), *range(14000, 16001)) if binom_error(n, 1 / 21) >= 0.01]
print(f"rare shape, 1 in 21: error {binom_error(64, 1 / 21):.4f} at n=64, {binom_error(800, 1 / 21):.4f} at 800; still 1% or more at n={bad[-1]}, below from there")
print("the coin: n=64 without and with the half step", round(binom_error(64, 0.5), 5), round(binom_error(64, 0.5, shift=0.5), 5))
big = 11 * sqrt(1 / 21 * 20 / 21)
print(f"rare shape, 64 draws: {64 / 21:.2f} big ones on average; one is {11 / (big * 8):.3f} sd of the sum")
for lam in (3, 10):
    k = np.arange(80)
    F = stats.poisson.cdf(k, lam)
    z = Phi_all((k - lam) / sqrt(lam))
    print(f"Poisson with mean {lam}, the limit if the big one comes {lam} times on average for every n: error {max(np.abs(F - z).max(), np.abs(np.r_[0, F[:-1]] - z).max()):.4f}, with the half step {np.abs(F - Phi_all((k + 0.5 - lam) / sqrt(lam))).max():.4f}; one part is {1 / sqrt(lam):.3f} sd of the sum")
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
print(f"the bound 25 b^(1/4) for 100 fair flips, b = 0.1: {25 * 0.1 ** 0.25:.1f}")
# The exchange itself, by quadrature: parts +-1/sqrt n, h = cos (|h'''| <= 1).
for n in (4, 16, 64):
    x = 1 / sqrt(n)
    # E cos of a sum of independent symmetric parts is the product of the parts' averages.
    stages = [np.cos(x) ** (n - k) * exp(-x * x / 2) ** k for k in range(n + 1)]
    print(f"h = cos, {n} coin parts: E h(S) = {stages[0]:.6f}, E h(Z) = {stages[-1]:.6f}, largest single swap {max(abs(np.diff(stages))):.2e}, bound for all {0.4327 * x:.4f}")

# The figure: four parts that are low four times out of five, h = sin.
out = []
for k in range(5):
    j = np.arange(5 - k)
    x = (j - 0.2 * (4 - k)) / 0.8
    out.append(exp(-k / 8) * (stats.binom.pmf(j, 4 - k, 0.2) * np.sin(x)).sum())
print("four lopsided parts, E sin(S) with 0 to 4 of them normal:", " ".join(f"{v:.4f}" for v in out), f"; the skew term predicts {-0.75 / 6 * exp(-0.5):.4f} for the first")
print("Lindeberg's counterexample, X_k = +-1 but +-k with chance 1/k^2: var -> 2, limit variance 1 of 2; Pr[S/sd <= 1] -> Phi(sqrt 2) =", round(Phi(sqrt(2)), 4), "not", round(Phi(1), 4))
rng = np.random.default_rng(5)
n, hits, total = 5000, 0, 0
k = np.arange(1, n + 1)
sd = sqrt(sum(1 - 1 / k**2.0 + 1))
for _ in range(20):
    size = np.where(rng.random((500, n)) < 1 / k**2.0, k, 1) * rng.choice([-1, 1], size=(500, n))
    hits += (size.sum(1) / sd <= 1).sum()
    total += 500
print(f"  simulated with n = {n}: {hits / total:.3f} (se {sqrt(hits / total * (1 - hits / total) / total):.3f})")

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

n, hi, lo = 30, 0, 0
for _ in range(20):
    x, y = rng.exponential(size=(50_000, n)), rng.exponential(size=(50_000, n))
    z = (x.mean(1) - y.mean(1)) / np.sqrt((x.var(1, ddof=1) + y.var(1, ddof=1)) / n)
    lo += (z < -1.96).sum()
    hi += (z > 1.96).sum()
print(f"simulated, difference of two groups of 30 waits, 1000000 runs: tails {lo / 1e6:.4f} and {hi / 1e6:.4f} (se {sqrt(.026 / 1e6):.4f})")
n, p = 1000, 0.01
skew = (1 - 2 * p) / sqrt(n * p * (1 - p))
edge = lambda x: Phi_all(x) + skew / 6 * (1 - x * x) * stats.norm.pdf(x)
print(f"counts, 1,000 requests at 1%: largest error of the curve {binom_error(n, p):.4f}, with the skew term {binom_error(n, p, edge):.4f}, with the half step {binom_error(n, p, shift=.5):.4f}, with both {binom_error(n, p, edge, .5):.4f}")

head("The pager: 1,000 requests at 5%, 100 failures or more")
s = sqrt(47.5)
ex = stats.binom.sf(99, 1000, .05)
print(f"sd {s:.3f}; exact {ex:.2e}; normal at 100 {stats.norm.sf(50 / s):.2e} ({ex / stats.norm.sf(50 / s):.0f} times too small); at 99.5 {stats.norm.sf(49.5 / s):.2e} ({ex / stats.norm.sf(49.5 / s):.0f} times)")
b = .95 / s
sup = max(max(abs(stats.binom.cdf(k, 1000, .05) - Phi((k - 50) / s)), abs(stats.binom.cdf(k - 1, 1000, .05) - Phi((k - 50) / s))) for k in range(1001))
print(f"b = {b:.3f}, bound 0.56 b = {0.56 * b:.3f}; true largest error {sup:.4f}, {binom_error(1000, .05, shift=.5):.4f} at half counts")

head("Heavy tails: Pareto draws, P[X > x] = x^-a for x > 1")
print("share of the sum of squared distances from the average that belongs to the furthest draw, simulated: median (5% to 95%)")
for name, a in (("exponential", None), ("1.5", 1.5), ("0.69", 0.69)):
    for n, runs in ((100, 20_000), (1000, 10_000), (10_000, 2_000)):
        share = []
        for _ in range(runs // 200):
            U = 1 - rng.random((200, n))
            x = -np.log(U) if a is None else U ** (-1 / a)
            d = (x - x.mean(1, keepdims=True)) ** 2
            share.append(d.max(1) / d.sum(1))
        q = np.quantile(np.concatenate(share), (0.5, 0.05, 0.95))
        print(f"  {name}, {n} draws, {runs} runs: {q[0]:.4f} ({q[1]:.4f} to {q[2]:.4f})")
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


def wilson(k, n, z=1.96):
    q = k / n
    middle = (q + z * z / (2 * n)) / (1 + z * z / n)
    half = z * sqrt(q * (1 - q) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return middle - half, middle + half


def wilson_coverage(n, p):
    return sum(stats.binom.pmf(k, n, p) for k in range(n + 1) if wilson(k, n)[0] <= p <= wilson(k, n)[1])


for n, p in ((1068, .5), (1068, .4), (1068, .52), (200, .01), (300, .01), (1000, .001)):
    print(f"interval p^ +- 1.96 sqrt(p^(1-p^)/n), n={n}, p={p}: covers p with probability {coverage(n, p):.4f}; no success at all: {(1 - p)**n:.4f};  Wilson covers {wilson_coverage(n, p):.4f}")
print(f"Wilson's interval for 0 of 200: {wilson(0, 200)[0]:.4f} to {wilson(0, 200)[1]:.4f};  for 2 of 200: {wilson(2, 200)[0]:.4f} to {wilson(2, 200)[1]:.4f}")
sd1 = 100 * sqrt(.25 / 1068)
sb = 2 * sqrt(pi / 2)
print(f"sampling sd of one poll of 1,068: {sd1:.2f} points; a normal shared error of 2 points on average has sd {sb:.2f}; E|G| = {sqrt(2 / pi):.3f} sd")
for m in (1, 10, 100):
    r = sqrt(sd1**2 / m + sb**2)
    print(f"average of {m} polls: sampling alone {sd1 / sqrt(m):.2f}, with the shared error {r:.2f}; 1.96 sampling sd is {1.96 * sd1 / sqrt(m) / r:.2f} of the real sd and covers {2 * Phi(1.96 * sd1 / sqrt(m) / r) - 1:.3f}")
