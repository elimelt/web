"""Every computed number on the page, in the order it appears. About a minute.
    python3 check.py > check.txt
"""
import json
import math
from fractions import Fraction as F
from pathlib import Path

import numpy as np
import sympy as sp
from scipy import integrate, optimize, stats

H = lambda n: sum(1 / k for k in range(1, n + 1))
rng = np.random.default_rng(2026)


def head(s: str) -> None:
    print(f"\n== {s}")


head("whole steps")
for P in (F(1, 3), F(1, 7), F(1, 1024)):
    # partial sums far enough out that the tail is below 1e-15
    far, x = int(45 / float(P)), float(P)
    ks = np.arange(1, far)
    pm = x * (1 - x) ** (ks - 1)
    print(f"p={P}: mean {np.sum(ks * pm):.10f} (1/p {float(1 / P):.10f}), variance {np.sum(ks**2 * pm) - np.sum(ks * pm) ** 2:.6f} (q/p^2 {float((1 - P) / P**2):.6f})")
x, r = F(2, 7), 3
nb = {n: math.comb(n - 1, r - 1) * x**r * (1 - x) ** (n - r) for n in range(r, 400)}
state = {0: F(1)}  # the same by running the flips: chance of j successes so far
byrun = {}
for n in range(1, 40):
    byrun[n] = state.get(r - 1, 0) * x
    state = {j: state.get(j, 0) * (1 - x) + (state.get(j - 1, 0) * x) for j in range(r)}
assert all(byrun[n] == nb.get(n, 0) for n in byrun)
print(f"third success at p=2/7: formula = enumeration for 39 tries; mean {float(sum(n * q for n, q in nb.items())):.6f} (r/p {r / float(x):.6f})")

head("continuous time")
t, l = sp.symbols("t lambda", positive=True)
G = sp.exp(-l * t)
m1, m2 = sp.integrate(G, (t, 0, sp.oo)), sp.integrate(2 * t * G, (t, 0, sp.oo))
print("mean", m1, " E[T^2]", m2, " variance", sp.simplify(m2 - m1**2))
half = 5700
rate = math.log(2) / half
print(f"carbon-14: rate {rate:.3e} a year, mean {1 / rate:,.0f} years, chance in the next hour {rate / 8766:.2e}")
print(f"shorter than the mean: {1 - math.exp(-1):.4f}")
lam, tt = 2.0, 0.7
print("geometric with steps of 1/m, rate 2, longer than 0.7:", {m: round((1 - lam / m) ** round(m * tt), 6) for m in (10, 100, 1000, 100000)}, f"limit {math.exp(-lam * tt):.6f}")

head("a mix of rates: the rate at age t, and its slope = -variance of the rate among those still waiting")
rates, w = np.array([6.0, 0.5]), np.array([0.7, 0.3])
def among(u):
    q = w * np.exp(-rates * u)
    q /= q.sum()
    return (q * rates).sum(), (q * rates**2).sum() - (q * rates).sum() ** 2
for u in (0, 0.3, 1, 2):
    d = (among(u + 1e-5)[0] - among(u - 1e-5)[0]) / 2e-5 if u else (among(1e-5)[0] - among(0)[0]) / 1e-5
    print(f"  t={u}: rate {among(u)[0]:.4f}, slope {d:.4f}, -variance {-among(u)[1]:.4f}")

head("giving up at age t")
sig = 0.6
G1 = stats.lognorm(sig).sf
mean = stats.lognorm(sig).mean()
grid = np.linspace(0.01, 12, 12_000)
peak = grid[(stats.lognorm(sig).pdf(grid) / G1(grid)).argmax()]
togo = lambda u: integrate.quad(G1, u, np.inf)[0] / G1(u)
pays = optimize.brentq(lambda u: togo(u) - mean, 1, 30)
print(f"lognormal, sigma 0.6: the rate peaks at {peak / mean:.2f} means, where {togo(peak) / mean:.2f} of a mean is left; a fresh try is better from {pays / mean:.1f} means on, reached by {G1(pays):.2%}")

head("races")
print(f"disks: MTTF 1,000,000 h = {1e6 / 8760:.0f} years; a year's share {8760 / 1e6:.2%}; 1,000 disks: one per 1,000 h = {1000 / 24:.1f} days")
rates = np.array([1.0, 2.0, 3.0])
T = rng.exponential(1 / rates, size=(1_000_000, 3))
first, who = T.min(1), T.argmin(1)
order = np.argsort(first)
print("clocks at 1, 2, 3 a minute, a million races. Share of C in each fifth, shortest first:", [round(float((who[q] == 2).mean()), 4) for q in np.array_split(order, 5)], "s.e. 0.0011")
print("mean length by winner:", [round(float(first[who == i].mean()), 4) for i in range(3)], f"(1/6 = {1 / 6:.4f})")
rest = np.delete(T, 2, 1)[who == 2] - first[who == 2, None]
print("C won; time still to run for A, B:", rest.mean(0).round(4), "(1, 0.5)")
a = (1 / 3) / math.gamma(1.25)
Tc = T.copy()
Tc[:, 2] = a * rng.weibull(4, 1_000_000)
first, who = Tc.min(1), Tc.argmin(1)
order = np.argsort(first)
print("the same with C ageing (Weibull, shape 4, same mean): C wins", round(float((who == 2).mean()), 4), "by fifth", [round(float((who[q] == 2).mean()), 4) for q in np.array_split(order, 5)])
def two(S):
    one = integrate.quad(S, 0, np.inf)[0]
    both = integrate.quad(lambda u: S(u) ** 2, 0, np.inf)[0]
    return both / one
print(f"two copies, first answer counts, as a share of one: no memory {two(lambda u: math.exp(-u)):.3f}, ageing (shape 4) {two(lambda u: math.exp(-u**4)):.3f}, a mix of rates 6 and 0.5 {two(lambda u: 0.7 * math.exp(-6 * u) + 0.3 * math.exp(-0.5 * u)):.3f}")

print(f"C ageing rings within ten seconds with chance {1 - math.exp(-((1 / 6) / a) ** 4):.3f}")

def room(u):
    """1,000 disks, each replaced after a Weibull wait of shape 4 and mean 5 years. None due in the next u hours,
    seen from a moment when their ages are spread as they are in the long run."""
    scale = 5 * 8760 / math.gamma(1.25)
    left = integrate.quad(lambda x: math.exp(-(x / scale) ** 4), u, 10 * scale)[0] / (5 * 8760)
    return left**1000
print("1,000 disks that wear out (mean 5 years): none due in the next 1, 2, 4 average gaps:", [round(room(g * 43.8), 4) for g in (1, 2, 4)], "e^-g:", [round(math.exp(-g), 4) for g in (1, 2, 4)])

head("a clock that starts over")
horizon = 200_000.0
marks = np.cumsum(rng.exponential(1.0, int(horizon * 1.01)))
marks = marks[marks < horizon]
at = rng.uniform(marks[0], marks[-1], 1_000_000)
i = np.searchsorted(marks, at)
print(f"gap found at a random moment, unit clock: {(marks[i] - marks[i - 1]).mean():.3f}; since the last {(at - marks[i - 1]).mean():.3f}, to the next {(marks[i] - at).mean():.3f} (s.e. about 0.005)")
print(f"blocks at 6 an hour: gap over an hour {math.exp(-6):.5f}, one in {math.exp(6):.0f}, every {math.exp(6) / 144:.1f} days; 1% of the power: a block every {100 / 6:.1f} h")
heads = rng.random(len(marks)) < 0.3
h, o = marks[heads], marks[~heads]
bins = np.arange(0, horizon, 1.0)
ch, co = np.histogram(h, bins)[0], np.histogram(o, bins)[0]
print(f"split by a coin of bias 0.3: gaps of the heads have mean {np.diff(h).mean():.3f} (1/0.3 = {1 / 0.3:.3f}), sd/mean {np.diff(h).std() / np.diff(h).mean():.3f}; correlation of the counts per unit {np.corrcoef(ch, co)[0, 1]:.4f} (s.e. {1 / math.sqrt(len(ch)):.4f})")

head("until every one has come: n = 100")
N = 100
print(f"mean n H_n = {N * H(N):.2f}; n(ln n + 0.5772) = {N * (math.log(N) + 0.5772157):.2f}; sd {math.sqrt(sum((N / j) ** 2 - N / j for j in range(1, N + 1))):.1f}")
when = [N * (H(N) - H(N - j)) for j in range(N + 1)]
print("mean number of requests until the j-th new server:", {j: round(when[j], 1) for j in (1, 50, 63, 90, 99, 100)})
def law(n, top):
    """Pr[N <= m] for m = 0..top, by following how many have been seen."""
    q = np.zeros(n + 1)
    q[0] = 1
    j = np.arange(n + 1)
    out = [0.0]
    for _ in range(top):
        q = q * j / n + np.concatenate(([0], q[:-1] * (n - j[:-1]) / n))
        out.append(q[n])
    return np.array(out)
small = law(3, 6)
exact = [sum(1 for c in np.ndindex(*(3,) * m) if len(set(c)) == 3) / 3**m if m else 0 for m in range(7)]
assert np.allclose(small, exact)
c = law(N, 3000)
print("  sure   exact   limit law  n ln(n/d)")
for s in (0.5, 0.9, 0.95, 0.99, 0.999):
    lim = N * math.log(N) - N * math.log(-math.log(s))
    print(f"  {s:<6} {int(np.argmax(c >= s)):>5}   {lim:8.1f}   {N * math.log(N / (1 - s)):8.1f}")
print(f"at the mean, 519: {c[519]:.4f}")
for n in (10, 100, 1000):
    cc = law(n, int(n * (math.log(n) + 12)))
    ms = np.arange(1, len(cc))
    d = np.abs(cc[1:] - np.exp(-np.exp(-(ms / n - math.log(n)))))
    print(f"  n={n}: largest distance to the limit law {d.max():.4f}")
S = np.sort(rng.exponential(1, (200_000, N)), 1)
gaps = np.diff(S, axis=1, prepend=0)
print("gaps between rings of 100 unit clocks, times the number still silent (1 each):", (gaps.mean(0) * np.arange(N, 0, -1))[[0, 49, 98, 99]].round(3), "sd of the last ring", round(float(S[:, -1].std()), 3), f"({math.sqrt(sum(1 / j**2 for j in range(1, N + 1))):.3f}); pi/sqrt 6 = {math.pi / math.sqrt(6):.3f}")

head("depoissonizing: T is the time of the N-th request, requests at rate n")
runs, n = 20_000, 100
diff = np.empty(runs)
num = np.empty(runs)
for z in range(runs):
    fresh = rng.geometric(np.arange(n, 0, -1) / n)
    m = fresh.sum()
    num[z] = m
    diff[z] = rng.gamma(m) - m
print(f"E[(nT - N)^2] simulated {np.mean(diff**2):.1f} (s.e. {np.std(diff**2) / math.sqrt(runs):.1f}), n H_n = {n * H(n):.1f}; correlation with N {np.corrcoef(diff, num)[0, 1]:.3f}")

head("unequal chances")
def mean_all(ps):
    ps = np.asarray(ps, float)
    f = lambda u: 1 - np.exp(np.log(-np.expm1(-ps * u)).sum()) if u > 0 else 1.0
    end = 60 / ps.min()
    cuts = np.concatenate(([0], np.geomspace(0.01 / ps.max(), end, 120)))
    return sum(integrate.quad(f, a, b, epsabs=1e-8, epsrel=1e-10)[0] for a, b in zip(cuts, cuts[1:]))
def mean_exact(ps):
    """Inclusion-exclusion over the sets of those still missing, in fractions."""
    n = len(ps)
    return sum((-1) ** (bin(s).count("1") + 1) / sum(ps[i] for i in range(n) if s >> i & 1) for s in range(1, 1 << n))
ps = [F(1, 2), F(1, 4), F(1, 8), F(1, 8)]
print(f"check on 1/2, 1/4, 1/8, 1/8: {mean_all(ps):.6f} = {float(mean_exact(ps)):.6f}")
print(f"check on 100 equal: {mean_all([0.01] * 100):.4f}")
even, zipf = np.full(1000, 1e-3), 1 / np.arange(1, 1001) / H(1000)
print(f"1,000 keys: even {mean_all(even):,.0f}; popularity 1/rank {mean_all(zipf):,.0f}, {mean_all(zipf) / mean_all(even):.1f} times; rarest key asked for once in {1 / zipf[-1]:,.0f}")
rare = np.array([0.9999 / 99] * 99 + [1e-4])
print(f"100 branches, one hit once in 10,000: {mean_all(rare):,.0f}")

head("the Gumbel law twice")
print("-ln of a unit clock below c:", [round(float((-np.log(rng.exponential(1, 1_000_000)) < q).mean()), 4) for q in (-1, 0, 1, 2)], "exp(-exp(-c)):", [round(math.exp(-math.exp(-q)), 4) for q in (-1, 0, 1, 2)])

# What the race figure must agree with: exact shares by fifth, C with and without ageing.
def fifths(la, lb, lc, ages):
    a = (1 / lc) / math.gamma(1.25)
    S = lambda u: math.exp(-(la + lb) * u - ((u / a) ** 4 if ages else lc * u))
    hc = lambda u: 4 * u**3 / a**4 if ages else lc
    cut = [0.0] + [optimize.brentq(lambda u: S(u) - 1 + j / 5, 0, 40) for j in range(1, 5)] + [40.0]
    out = []
    for lo, hi in zip(cut, cut[1:]):
        hi = min(hi, lo + 30 / (la + lb))
        tot = integrate.quad(lambda u: S(u) * (la + lb + hc(u)), lo, hi, limit=300)[0]
        c = integrate.quad(lambda u: S(u) * hc(u), lo, hi, limit=300)[0]
        out.append([(tot - c) / tot * la / (la + lb), (tot - c) / tot * lb / (la + lb), c / tot])
    return {"rates": [la, lb, lc], "ages": ages, "cuts": cut[1:-1], "fifths": out}
cases = [fifths(*c) for c in [(1, 2, 3, False), (1, 2, 3, True), (4, 1, 1, True), (0.5, 0.5, 4, True), (4, 4, 0.5, True)]]
print("\nfigure, rates 1, 2, 3 and C ageing, C by fifth:", [round(f[2], 4) for f in cases[1]["fifths"]], "in all", round(sum(f[2] for f in cases[1]["fifths"]) / 5, 4))
(Path(__file__).parent / "race.json").write_text(json.dumps(cases) + "\n")
