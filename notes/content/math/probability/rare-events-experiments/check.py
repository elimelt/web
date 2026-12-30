"""Every number on the page that estimate.py doesn't print. Exact unless it says simulated.
Writes figure.json, which the figure's tests compare with. Run: python3 check.py > check.txt"""
import itertools, json
from fractions import Fraction as F
from math import comb, exp, factorial, log, log2, pi, prod, sqrt
import numpy as np
from scipy.optimize import brentq, minimize_scalar
from scipy.stats import binom, chi2, gamma, hypergeom, norm

n, p, a = 1000, 0.05, 100
k = np.arange(n + 1)


def head(s): print(f"\n== {s}")


def D(q, r):
    q, r = np.asarray(q, float), np.asarray(r, float)
    m = q > 0
    return float((q[m] * np.log(q[m] / r[m])).sum())


def D2(q, r): return D([q, 1 - q], [r, 1 - r])


# exact, in fractions, against SciPy
FP = sum(comb(n, j) * 5**j * 95 ** (n - j) for j in range(a, n + 1))
P = float(F(FP, 100**n))
head("the pager")
print(f"P(100 or more) = {P:.6e}, one run in {1/P:.4g}; SciPy {binom.sf(a-1, n, p):.6e}")


def relative(q):
    """Standard deviation of one run's value, as a multiple of P."""
    j = k[a:]
    return sqrt(np.exp(2 * binom.logpmf(j, n, p) - binom.logpmf(j, n, q)).sum() / P**2 - 1)


print(f"at 10% simulated: relative error of 10,000 runs {relative(.1)/100:.4f}; plain runs for the same: {1/(P*(relative(.1)/100)**2):.3g}")
print(f"factor saved: {1/(P*(relative(.1)/100)**2)/1e4:.3g}")
best = minimize_scalar(relative, bounds=(.09, .12), method="bounded")
print(f"best rate {best.x:.4f}, relative error of 10,000 runs {best.fun/100:.4f}")

head("a grid of simulated rates: exact relative error of 10,000 runs, share of runs with an alarm; 4,000 simulated estimates each")
rng = np.random.default_rng(1)
out = []
print(" rate  rel.err  alarms    median/P   5%/P    95%/P   zero  own 95% interval holds P")
for q in np.arange(5, 16) / 100:
    w = np.where(k >= a, np.exp(binom.logpmf(k, n, p) - binom.logpmf(k, n, q)), 0)
    K = rng.binomial(n, q, (4000, 10_000))
    e = w[K].mean(1); s = w[K].std(1) / 100
    lo, mid, hi = np.quantile(e, [.05, .5, .95]) / P
    cover = np.mean(abs(e - P) <= 1.96 * s)
    r = relative(q) / 100
    print(f"{q:.2f}  {r:8.3g}  {binom.sf(a-1, n, q):.2e}  {mid:8.3g} {lo:8.3g} {hi:8.3g}  {np.mean(e == 0):.3f}  {cover:.3f}")
    out.append(dict(rate=float(q), relative=r, near=float(1e4 * binom.pmf(np.arange(100, 106), n, q).sum()), alarms=float(binom.sf(a - 1, n, q)), cover=float(cover), zero=float(np.mean(e == 0))))

head("the largest weight, and what is left of the probability")
d = D2(.1, p)
top = (.05 / .1) ** 100 * (.95 / .9) ** 900
print(f"D(10%||5%) = {d:.6f}; n D = {n*d:.4f}; exp(-nD) = {exp(-n*d):.4e}; weight at 100 failures {top:.4e}")
at10 = binom.pmf(100, n, .1)
print(f"P(100 at 10%) = {at10:.5f}; Stirling {1/sqrt(2*pi*90):.5f}; P(100 at 5%) = {binom.pmf(100, n, p):.4e} = product {top*at10:.4e}; 1/1001 = {1/1001:.2e}")
r = (n - a) / (a + 1) * p / (1 - p)
print(f"ratio from 100 to 101: {r:.4f}; geometric sum 1/(1-r) = {1/(1-r):.4f}; P/P(100) = {P/binom.pmf(100, n, p):.4f}")
print(f"upper bound P(100)/(1-r) = {binom.pmf(100, n, p)/(1-r):.4e}")
for m in (1000, 10_000, 100_000):
    j = np.arange(m // 10, m + 1); lp = binom.logpmf(j, m, p); lnP = lp[0] + log(np.exp(lp - lp[0]).sum())
    print(f"n = {m}: -ln P / n = {-lnP/m:.5f}; it lies between {d:.5f} and {d+log(m+1)/m:.5f}; P = 10^{lnP/log(10):.1f}")
print(f"normal curve's exponent (0.05^2)/(2*0.05*0.95) = {.05**2/(2*.05*.95):.5f}, times 1000 = {.05**2/(2*.05*.95)*1000:.2f}; Hoeffding's 2*0.05^2 = {2*.05**2}")
# mode of the binomial with nq whole, and the bounds, on all small cases
bad = 0
for m in range(1, 41):
    for j in range(m + 1):
        q = F(j, m); pm = [comb(m, i) * q**i * (1 - q) ** (m - i) for i in range(m + 1)]
        bad += pm[j] != max(pm) or pm[j] < F(1, m + 1)
print(f"n up to 40, every k: cases where k is not the likeliest count at rate k/n, or is below 1/(n+1): {bad}")

head("two ways to go off")
low = binom.cdf(15, n, p)
print(f"P(15 or fewer) = {low:.4e}; both = {low+P:.4e}, over P {(low+P)/P:.1f}; D(1.5%||5%) = {D2(.015, p):.5f}")
print(f"at 10%, a run with 15 or fewer has probability {binom.cdf(15, n, .1):.1e}")

head("relative entropy")
print(f"D(5%||10%) = {D2(.05, .1):.5f}; exp of -1000 times it {exp(-1000*D2(.05,.1)):.2e}; true P(50 or fewer at 10%) {binom.cdf(50, n, .1):.2e}")
H = lambda q: -q * log2(q) - (1 - q) * log2(1 - q)
print(f"in bits: entropy at 10% {H(.1):.4f}; cost with a code for 5% {-.1*log2(.05)-.9*log2(.95):.4f}; difference {d/log(2):.4f}")
print(f"100 failures in 1,000: likelier at 10% than at 5% by {1/top:.3g}")

head("inside a false alarm")
c = binom.pmf(k, n, p) * (k >= a) / P
print(f"average failures given an alarm {(c*k).sum():.3f}; exactly 100: {c[100]:.4f}; at most 105: {c[:106].sum():.4f}")
one = (c * k).sum() / n; two = (c * k * (k - 1)).sum() / n / (n - 1)
print(f"one given request failed {one:.5f}; two given requests both {two:.6f}; square of the first {one**2:.6f}")
for m in (10, 100):
    j = np.arange(m + 1)
    mix = sum(c[t] * hypergeom.pmf(j, n, t, m) for t in range(a, 200))
    print(f"first {m} requests: total variation distance from independent 10%: {abs(mix-binom.pmf(j, m, .1)).sum()/2:.4f}; from 5%: {abs(mix-binom.pmf(j, m, .05)).sum()/2:.4f}")
near = lambda q: binom.pmf(np.arange(100, 106), n, q).sum()
print("runs of 10,000 with 100 to 105 failures: " + ", ".join(f"{q:.0%} {1e4*near(q):.3g}" for q in (.05, .06, .07, .08, .1, .13, .14, .15)))

head("a bad half")
g = lambda x, y: binom.logpmf(x, 500, p) + binom.logpmf(y, 500, p)
print(f"D(15%||5%) = {D2(.15, p):.5f}, times 500 = {500*D2(.15, p):.2f}, exp of the difference to nD {exp(500*D2(.15, p)-n*d):.3g}; exact, 50 and 50 against 75 and 25: {exp(g(50, 50)-g(75, 25)):.3g} times likelier")
print(f"weights at 10%: a run with 50 failures {exp(50*log(.5)+950*log(.95/.9)):.3g}, with 100 {top:.3g}, with 150 {exp(150*log(.5)+850*log(.95/.9)):.3g}")
print(f"at 15%: a run with 150 failures {exp(150*log(1/3)+850*log(.95/.85)):.3g}, with 100 {exp(100*log(1/3)+900*log(.95/.85)):.3g}")
print(f"spread from the largest weight alone: relative error of 10,000 runs at most {sqrt((top/P-1)/1e4):.4f}")

head("replies of 1, 4 and 16 KB with chances 60, 30, 10%, 500 of them, 2,500 KB or more")
v, pr, N, T = np.array([1, 4, 16]), np.array([.6, .3, .1]), 500, 2500


def sums(m):
    f = np.zeros(16 * m + 1); f[0] = 1; size = 1
    for _ in range(m):
        g = np.zeros_like(f)
        for x, q in zip(v, pr): g[x:] += q * f[:len(f) - x]
        f = g
    return f


f, f1 = sums(N), sums(N - 1)
PT = f[T:].sum()
given = [q * f1[T - x:].sum() / PT for x, q in zip(v, pr)]
print(f"average reply {v@pr:.1f} KB, expected total {N*(v@pr):.0f}; P = {PT:.3e}; average reply given that {(np.arange(len(f))[T:]*f[T:]).sum()/PT/N:.3f}")
M = lambda s: (pr * np.exp(s * v)).sum()
s = brentq(lambda s: (v * pr * np.exp(s * v)).sum() / M(s) - 5, 0, 1)
q = pr * np.exp(s * v) / M(s)
print(f"s = {s:.4f}, M = {M(s):.4f}; tilted shares {np.round(q,4)}; D = {D(q,pr):.5f} = sa - ln M = {5*s-log(M(s)):.5f}; exp(-nD) = {exp(-N*D(q,pr)):.2e}")
print(f"exact shares given 2,500 KB or more {np.round(given,4)}")
print(f"exact again with 5,000 replies: ", end="")
N2 = 5000
# scaled dynamic programme under the tilted distribution, then reweighted, to stay in range
f = np.zeros(16 * N2 + 1); f[0] = 1
for i in range(N2 - 1):
    hi = 16 * i + 1; g = np.zeros_like(f)
    for x, w in zip(v, q): g[x:hi + x] += w * f[:hi]
    f = g
tot = np.arange(len(f)); parts = []
for x, w in zip(v, q):
    y = tot + x; parts.append((w * f * np.where(y >= 5 * N2, np.exp(-s * np.maximum(0, y - 5 * N2)), 0)).sum())
print(np.round(np.array(parts) / sum(parts), 4))

head("Sanov's bounds checked on every mix of 3 kinds, n up to 14, in fractions")
pf = [F(6, 10), F(3, 10), F(1, 10)]; bad = 0; tot = 0
for m in range(1, 15):
    types = [(i, j, m - i - j) for i in range(m + 1) for j in range(m + 1 - i)]
    for t in types:
        mult = factorial(m) // prod(factorial(x) for x in t)
        under = lambda q: mult * prod(q[i] ** t[i] for i in range(3))
        sh = [F(x, m) for x in t]
        weight = prod((pf[i] / sh[i]) ** t[i] for i in range(3) if t[i])
        own = under(sh); tot += 1
        rival = max(factorial(m) // prod(factorial(x) for x in u) * prod(sh[i] ** u[i] for i in range(3)) for u in types)
        bad += under(pf) != weight * own or own != rival or own < F(1, (m + 1) ** 3)
print(f"mixes {tot}, violations {bad}")

head("100 jobs, mean 1 minute, 150 minutes or more")
J, L = 100, 150
pe = gamma.sf(L, J)
print(f"exponential: P = {pe:.3e}; n P(one > 50) = {100*exp(-50):.1e}")
rng = np.random.default_rng(2)
tt = gamma.isf(rng.random(200_000) * pe, J); g = rng.exponential(size=(200_000, J))
m = g.max(1) / g.sum(1) * tt
print(f"  given that (simulated, 200,000): total {tt.mean():.1f}; longest job median {np.median(m):.2f}, 5% to 95% {np.quantile(m,.05):.1f} to {np.quantile(m,.95):.1f}; on an ordinary day {np.median(g.max(1)):.2f}")
al = 2.5; xm = (al - 1) / al
print(f"heavy: P(X > x) = ({xm}/x)^{al} above {xm}; mean 1; variance {xm**2*al/((al-1)**2*(al-2)):.2f}")
tail = lambda x: np.minimum(1, (xm / np.maximum(x, xm)) ** al)
est = []
for _ in range(100):  # Asmussen and Kroese: the longest job last
    X = xm * rng.random((20_000, J - 1)) ** (-1 / al)
    est.append(J * tail(np.maximum(X.max(1), L - X.sum(1))))
est = np.concatenate(est)
print(f"  P = {est.mean():.5e} (simulated, standard error {est.std()/len(est)**.5:.1e}); n P(one > 50) = {J*float(tail(50)):.5e}; ratio to exponential {est.mean()/pe:.0f}")
big, rest, second, hits, runs, typical = [], [], [], 0, 0, []
for _ in range(200):
    X = xm * rng.random((20_000, J)) ** (-1 / al); S = X.sum(1); h = S >= L
    Y = np.sort(X[h], 1); big += list(Y[:, -1]); second += list(Y[:, -2]); rest += list(S[h] - Y[:, -1]); hits += h.sum(); runs += len(S)
big, rest, second = map(np.array, (big, rest, second))
print(f"  plain simulation: {hits} of {runs}, P = {hits/runs:.3e} ± {sqrt(hits)/runs:.1e}")
print(f"  given that: longest median {np.median(big):.1f}, 5% to 95% {np.quantile(big,.05):.1f} to {np.quantile(big,.95):.1f}; second median {np.median(second):.1f}; all others together median {np.median(rest):.1f}; longest above 30 in {np.mean(big>30):.3f}")
print(f"  within a factor: P/(n P(one > 50)) = {est.mean()/(J*float(tail(50))):.3f}")


def capped(e, name):
    print(f"  no job longer than 10: {name}: P = {e[0]:.2e} ± {e[1]:.1e} (simulated by tilting)")


def tilt_grid(pdf_cdf, lower):
    """Jobs stopped at 10 minutes, on a fine grid, tilted to a mean of 1.5."""
    edges = np.concatenate([np.geomspace(max(lower, 1e-6), 10, 40_001)])
    c = pdf_cdf(edges); mass = np.diff(c); x = (edges[1:] + edges[:-1]) / 2
    mass = np.append(mass, 1 - c[-1]); x = np.append(x, 10.0); mass /= mass.sum()
    mean = lambda s: (x * mass * np.exp(s * x)).sum() / (mass * np.exp(s * x)).sum()
    s = brentq(lambda s: mean(s) - 1.5, 0, 5)
    Mx = (mass * np.exp(s * x)).sum(); q = mass * np.exp(s * x) / Mx
    S = rng.choice(x, p=q, size=(40_000, J)).sum(1)
    w = np.exp(J * log(Mx) - s * S) * (S >= L)
    return w.mean(), w.std() / 200


capped(tilt_grid(lambda x: 1 - np.exp(-x), 0), "exponential")
capped(tilt_grid(lambda x: 1 - (xm / x) ** al, xm), "heavy")

json.dump(dict(P=P, grid=out, pager=dict(d=d), exponential=pe, heavy=float(est.mean()), heavy_big=float(np.median(big)), exp_big=float(np.median(m)), exp_total=float(tt.mean())), open("figure.json", "w"), indent=1)
