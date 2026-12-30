"""Every number on the maximum likelihood page. Exact where it can be, else simulated with its standard error.

python3 check.py > check.txt      (about half a minute)
"""

from fractions import Fraction as F
from itertools import combinations
from math import comb, exp, log, sqrt

import numpy as np
import sympy as sp
from scipy import stats

DROP = exp(1.959964**2 / 2)
rng = np.random.default_rng(312)


def title(text):
    print(f"\n== {text}")


# ---------------------------------------------------------------- two lists


def likelihood(total, first, second, both):
    """Chance that two independent lists of these lengths share `both` bugs."""
    if total < first + second - both:
        return F(0)
    return F(comb(first, both) * comb(total - first, second - both), comb(total, second))


def top(first, second, both):
    return first * second // both


def span(first, second, both, share=7):
    """First and last total whose likelihood is at least 1/share of the highest."""
    low = first + second - both
    if both == 0:
        n = low
        while likelihood(n, first, second, 0) * share < 1:
            n += 1
        return n, None
    best = likelihood(max(low, top(first, second, both)), first, second, both)
    n = low
    while likelihood(n, first, second, both) * share < best:
        n += 1
    m = max(low, top(first, second, both))
    while likelihood(m + 1, first, second, both) * share >= best:
        m += 1
    return n, m


title("Two lists: 10 and 12 bugs")
for a in range(1, 9):
    for b in range(1, 9):
        for m in range(1, min(a, b) + 1):
            low = a + b - m
            values = {n: likelihood(n, a, b, m) for n in range(low, a * b + 3)}
            best = max(values.values())
            assert max(n for n, v in values.items() if v == best) == max(low, top(a, b, m)) == top(a, b, m)
print("highest total is floor(a b / m) for all lists up to 8 and 8, by search")
print("L(17), L(19), L(20), L(40), L(100) at overlap 6:", *(f"{float(likelihood(n, 10, 12, 6)):.4f}" for n in (16, 17, 19, 20, 40, 100)), "(first is 16)")
for m in range(10, -1, -1):
    lo, hi = span(10, 12, m)
    best = 120 // m if m else None
    print(f"overlap {m:2d}: found {22 - m}, top {best}, L(top) {float(likelihood(best, 10, 12, m)) if m else 1:.4f}, at least 1/7 of the top from {lo} to {hi}")
print("overlap 0: L(100), L(1000), L(10000):", *(f"{float(likelihood(n, 10, 12, 0)):.4f}" for n in (100, 1000, 10000)))
print("sum of L over all totals to 20,000, overlap 6:", f"{sum(comb(10, 6) * comb(n - 10, 6) / comb(n, 12) for n in range(16, 20001)):.4f}")
print("sum of L over totals to 1e3, 1e4, overlap 1 (grows like ln):", *(f"{sum(comb(10, 1) * comb(n - 10, 11) / comb(n, 12) for n in range(21, e)):.1f}" for e in (1001, 10001)))
approx = sqrt(10 * 12 * (10 - 6) * (12 - 6) / 6**3)
print(f"large-sample standard error sqrt(n1 n2 (n1-m)(n2-m)/m^3) = {approx:.2f}")

SPANS = {m: span(10, 12, m) for m in range(0, 11)}
cover = []
for n in range(12, 4001):
    hit = sum(likelihood(n, 10, 12, m) for m, (lo, hi) in SPANS.items() if m >= 22 - n and lo <= n and (hi is None or n <= hi))
    cover.append((float(hit), n))
print(f"the 1/7 range holds the true total with probability {min(cover)[0]:.3f} (at {min(cover)[1]}) or more, for every total from 12 to 4,000")
print("above 4,000 at least one shared bug has probability below 120/N < 0.03, and with none the range is 73 up")
print(f"e^(1.96^2/2) = {DROP:.2f}")

# ------------------------------------------------- estimates and information

title("Estimate, information")
x, lam, mu, p, tau = sp.symbols("x lambda mu p tau", positive=True)
v = sp.symbols("v", positive=True)
xr = sp.symbols("x", real=True)


def info(logf, theta, mean):
    s = sp.diff(logf, theta)
    zero, square, bend = (sp.simplify(mean(e)) for e in (s, s**2, -sp.diff(s, theta)))
    assert zero == 0 and sp.simplify(square - bend) == 0
    return sp.simplify(square)


expo = lambda rate: lambda e: sp.integrate(sp.expand(e) * rate * sp.exp(-rate * x), (x, 0, sp.oo))
gauss = lambda e: sp.integrate(sp.expand(e.subs(x, xr)) * sp.exp(-((xr - mu) ** 2) / (2 * v)) / sp.sqrt(2 * sp.pi * v), (xr, -sp.oo, sp.oo))
coin = lambda e: sp.simplify(p * e.subs(x, 1) + (1 - p) * e.subs(x, 0))
print("coin p:", info(x * sp.log(p) + (1 - x) * sp.log(1 - p), p, coin))
print("exponential rate:", info(sp.log(lam) - lam * x, lam, expo(lam)))
print("exponential mean:", info(-sp.log(tau) - x / tau, tau, expo(1 / tau)))
print("normal mean:", info(-((x - mu) ** 2) / (2 * v) - sp.log(v) / 2, mu, gauss))
print("normal variance:", info(-((x - mu) ** 2) / (2 * v) - sp.log(v) / 2, v, gauss))

title("Crash rate n / sum(x), true rate 1")
for n in (10, 25, 100):
    # sum(x) is gamma(n), so 1/mean has mean n/(n-1) and variance n^2/((n-1)^2 (n-2))
    draws = n / rng.gamma(n, size=400_000)
    se = 1 / draws * 0 + 1 / sqrt(n)
    # height of the likelihood at the true rate against the top: (e^{1-r} r)^n with r = 1/draws
    r = 1 / draws
    inside = np.exp(n * (np.log(r) + 1 - r)) * 7 >= 1
    print(f"n={n}: mean {n / (n - 1):.4f} (simulated {draws.mean():.4f}), sd {n / ((n - 1) * sqrt(n - 2)):.4f} (simulated {draws.std():.4f}), rule 1/sqrt(n) {1 / sqrt(n):.4f}, in the 1/7 range {inside.mean():.4f} +- {sqrt(inside.mean() * (1 - inside.mean()) / 400_000):.4f}")

title("Average log-likelihood = -entropy - relative entropy")
q = np.array([0.5, 0.3, 0.2])
m = np.array([0.6, 0.25, 0.15])
print(f"{(q * np.log(m)).sum():.10f} = {(q * np.log(q)).sum() - (q * np.log(q / m)).sum():.10f}")

# ------------------------------------------------------------ serial numbers

title("Serial numbers 1..N, k seen, largest M")
for N, k in ((7, 1), (9, 3), (12, 5), (14, 2)):
    sets = list(combinations(range(1, N + 1), k))
    avg = lambda f: F(sum(f(s) for s in sets), len(sets))
    corrected = lambda s: F(max(s) * (k + 1), k) - 1
    middle = lambda s: F(2 * sum(s), k) - 1
    assert avg(max) == F(k * (N + 1), k + 1)
    assert avg(corrected) == N == avg(middle)
    assert avg(lambda s: max(s) * (max(s) + 1)) == F(k * (N + 1) * (N + 2), k + 2)
    assert avg(lambda s: (corrected(s) - N) ** 2) == F((N - k) * (N + 1), k * (k + 2))
    assert avg(lambda s: (middle(s) - N) ** 2) == F((N - k) * (N + 1), 3 * k)
    raw = avg(lambda s: F(max(s) - N) ** 2)
    assert raw == F(k * (N - k) * (N + 1), (k + 1) ** 2 * (k + 2)) + F(N - k, k + 1) ** 2
print("means and mean squared errors of the three estimates hold exactly on all subsets, four sizes")
for N in (1000,):
    for k in (5, 10, 40, 160):
        a = (N - k) * (N + 1) / (k * (k + 2))
        b = (N - k) * (N + 1) / (3 * k)
        c = k * (N - k) * (N + 1) / ((k + 1) ** 2 * (k + 2)) + ((N - k) / (k + 1)) ** 2
        print(f"N={N} k={k}: typical error (root of mean square): largest {sqrt(c):.1f}, largest corrected {sqrt(a):.1f}, twice the mean {sqrt(b):.1f}; average shortfall of the largest {(N - k) / (k + 1):.1f}; ratio of squares {c / a:.2f}")
big = 10**9
for k in (10, 40, 160):
    # 95% upper end from the cliff: Pr[M <= m] ~ (m/N)^k = 0.05
    print(f"k={k}: relative error {sqrt((big - k) * (big + 1) / (k * (k + 2))) / big:.4f}, 1/k {1 / k:.4f}; 95% upper end M x {0.05 ** (-1 / k):.3f}; 1/7 of the top at M x {7 ** (1 / k):.3f}")

title("Dividing the squared deviations of n normal values by c: mean squared error / sigma^4")
for n in (5, 20):
    v_ = n - 1
    mse = lambda c: F(2 * v_, c * c) + (F(v_, c) - 1) ** 2
    best = min(range(1, 100), key=mse)
    print(f"n={n}:", ", ".join(f"c={c}: {float(mse(c)):.4f}" for c in (n - 1, n, n + 1, n + 2)), f"best whole c {best}")
print(f"floor for unbiased estimates of the variance, 1/(n I) with I = 1/(2 sigma^4), n=5: {2 / 5:.4f}")
sim = rng.normal(size=(1_000_000, 5))
ss = ((sim - sim.mean(1, keepdims=True)) ** 2).sum(1)
for c in (4, 5, 6):
    e = (ss / c - 1) ** 2
    print(f"simulated n=5 c={c}: mean {(ss / c).mean():.4f}, mean squared error {e.mean():.4f} +- {e.std() / 1000:.4f}")

# ------------------------------------------------------------- shared blind spots

title("Two reviewers, 100 bugs, half of one kind and half of another")
CASES = {
    "all alike, 45% each": ((0.45, 0.45), (0.45, 0.45)),
    "half easy 80%, half hard 10%, for both": ((0.8, 0.8), (0.1, 0.1)),
    "opposite strengths": ((0.8, 0.1), (0.1, 0.8)),
}
RUNS = 20_000
SPAN = {}
for name, kinds in CASES.items():
    e1 = sum(a for a, _ in kinds) / 2
    e2 = sum(b for _, b in kinds) / 2
    e12 = sum(a * b for a, b in kinds) / 2
    found = 100 * (e1 + e2 - e12)
    draws = []
    n1 = n2 = both = 0
    for a, b in kinds:
        one, two = rng.random((RUNS, 50)) < a, rng.random((RUNS, 50)) < b
        n1, n2, both = n1 + one.sum(1), n2 + two.sum(1), both + (one & two).sum(1)
    ok = both > 0
    est = np.where(ok, n1 * n2 // np.maximum(both, 1), 10**9)
    held = 0
    for a, b, m_ in zip(n1[:4000], n2[:4000], both[:4000]):
        key = (int(min(a, b)), int(max(a, b)), int(m_))
        if key not in SPAN:
            t = max(key[0] * key[1] // key[2], key[0] + key[1] - key[2]) if key[2] else None
            SPAN[key] = (likelihood(t, *key) if t else F(1))
        held += likelihood(100, *key) * 7 >= SPAN[key]
    print(f"{name}: each finds {100 * e1:.0f} and {100 * e2:.0f}, both {100 * e12:.1f}, found by either {found:.1f}, unseen {100 - found:.1f}; n1 n2/m of the averages {100 * e1 * e2 / e12:.1f}; simulated median estimate {np.median(est):.0f}, middle 90% {np.percentile(est, 5):.0f} to {np.percentile(est, 95):.0f}; 1/7 range holds 100 in {held} of 4000 = {held / 4000:.3f} +- {sqrt(held / 4000 * (1 - held / 4000) / 4000):.3f}")

title("Ten times as many bugs, half easy and half hard")
n1 = rng.binomial(500, 0.8, RUNS), rng.binomial(500, 0.1, RUNS)
b1 = rng.binomial(n1[0], 0.8), rng.binomial(n1[1], 0.1)
only2 = rng.binomial(500 - n1[0], 0.8), rng.binomial(500 - n1[1], 0.1)
N1, N2, B = sum(n1), sum(b1) + sum(only2), sum(b1)
est = N1 * N2 // B
print(f"1,000 bugs: median {np.median(est):.0f}, middle 90% {np.percentile(est, 5):.0f} to {np.percentile(est, 95):.0f}")

title("Two lists: Chapman's (n1+1)(n2+1)/(m+1) - 1")
print(f"for 10, 12, 6: {float(F(11 * 13, 7) - 1):.1f}; for 10, 12, 0: {11 * 13 - 1}")
for n in (16, 20, 22, 23, 30, 40, 100):
    mean = sum(likelihood(n, 10, 12, m) * (F(11 * 13, m + 1) - 1) for m in range(max(0, 22 - n), 11))
    none = likelihood(n + 1, 11, 13, 0)
    assert mean == (n + 1) * (1 - none) - 1 and (none == 0) == (n <= 22)
    print(f"total {n}: exact mean {float(mean):.3f}")

title("Serial numbers: only one function of the largest is unbiased for every N")
for k in (1, 3, 6):
    g = {}
    for N in range(k, 40):
        known = sum(g[m] * comb(m - 1, k - 1) for m in range(k, N))
        g[N] = (F(N) * comb(N, k) - known) / comb(N - 1, k - 1)
        assert g[N] == F(N * (k + 1), k) - 1
print("solved one N at a time for k = 1, 3, 6 up to 39: always M + M/k - 1")
for k in (1, 3, 5, 10, 100):
    print(f"k={k}: standard deviation / (N/k) for large N {sqrt(k / (k + 2)):.2f}")

title("Mixture of N(0,1) and N(c,s^2), half each; data from N(0,1)")
sample = rng.normal(size=200)
c = sample[0]
for power in (0, 1, 10, 100, 1000):
    # log density of the narrow half; at the point c itself it is ln(1/s) - ln(2 pi)/2
    wide = -(sample**2) / 2
    with np.errstate(over="ignore"):
        narrow = power * log(10) - 0.5 * np.where(sample == c, 0.0, ((sample - c) / 10.0 ** -min(power, 150)) ** 2)
    rel = np.logaddexp(wide, narrow) - log(2) - wide
    print(f"s = 1e-{power}: log-likelihood against the truth {rel.sum():.1f}")

title("Three reviewers, 100 bugs, half found 80% of the time and half 10%, by all")
n = np.zeros((3, RUNS), int)
seen = np.zeros(RUNS, int)
for chance in (0.8, 0.1):
    hits = rng.random((3, RUNS, 50)) < chance
    n += hits.sum(2)
    seen += hits.any(0).sum(1)
best = np.empty(RUNS)
for i in range(RUNS):
    # three independent lists of these lengths: L(N)/L(N-1) = prod(N - n_i) / (N^2 (N - seen))
    a, b, c_ = (int(v) for v in n[:, i])
    total = f = int(seen[i])
    while (total + 1 - a) * (total + 1 - b) * (total + 1 - c_) >= (total + 1) ** 2 * (total + 1 - f):
        total += 1
    best[i] = total
print(f"found by any {seen.mean():.1f}; median estimate {np.median(best):.0f}, middle 90% {np.percentile(best, 5):.0f} to {np.percentile(best, 95):.0f}; at least 100 in {(best >= 100).sum()} of {RUNS}")
