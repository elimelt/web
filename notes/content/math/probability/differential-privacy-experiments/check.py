"""Every number on the differential privacy page that isn't from a source.
Exact where it can be (fractions, sums of binomials), otherwise simulated with a fixed seed.
    python3 check.py > check.txt        also writes reference.json for the figures' tests
"""

import os

os.environ.setdefault("OMP_NUM_THREADS", "1")  # small matrices: one thread is faster
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

import json
import math
import random
from fractions import Fraction
from pathlib import Path

import numpy as np
from mpmath import mp, mpf
from scipy.integrate import quad
from scipy.optimize import brentq
from scipy.stats import binom, norm

import private_count

mp.dps = 40
exp, ln, sqrt = math.exp, math.log, math.sqrt
ref = {}
belief = lambda t: 1 / (1 + exp(-t))


def head(s):
    print(f"\n== {s}")


# ------------------------------------------------------------------ randomized response
head("Answers by coin (Warner's design): truth with chance p, the opposite otherwise")
p = Fraction(3, 4)
print("p = 3/4: ratio p/(1-p) =", p / (1 - p), " eps = ln 3 =", round(ln(3), 4))


def local_sd(n, eps):
    p = belief(eps)
    return sqrt(n * p * (1 - p)) / (2 * p - 1)


print(f"n=120, eps=ln 3: standard deviation of the estimated count {local_sd(120, ln(3)):.2f}, closed form sqrt(n)/(2 sinh(eps/2)) {sqrt(120) / (2 * math.sinh(ln(3) / 2)):.2f}")
print("average number of yes answers with 41 of 120 true:", 41 * p + 79 * (1 - p), " estimate back:", (41 * p + 79 * (1 - p) - 30) * 2)
rng = np.random.default_rng(1)
yes = rng.binomial(41, 0.75, 400000) + rng.binomial(79, 0.25, 400000)
est = (yes - 30) * 2
print(f"simulated: mean {est.mean():.3f} sd {est.std():.3f} (400,000 surveys)")

# ------------------------------------------------------------------ integer noise
head("Integer noise with chances c a^|z|, a = e^-eps, c = (1-a)/(1+a)")


def geo(eps):
    a = exp(-eps)
    return dict(c=(1 - a) / (1 + a), mean_abs=2 * a / (1 - a * a), sd=sqrt(2 * a) / (1 - a), side=1 / (1 + a))


for eps in (0.1, 0.5, 1.0, ln(3)):
    a = mp.e ** (-mpf(eps))
    c = (1 - a) / (1 + a)
    N = int(200 / eps)
    s0 = sum(c * a ** abs(z) for z in range(-N, N + 1))
    s1 = sum(c * a ** abs(z) * abs(z) for z in range(-N, N + 1))
    s2 = sum(c * a ** abs(z) * z * z for z in range(-N, N + 1))
    g = geo(eps)
    assert abs(s0 - 1) < 1e-12 and abs(s1 - g["mean_abs"]) < 1e-9 and abs(mp.sqrt(s2) - g["sd"]) < 1e-9
    # difference of two geometric counts
    for z in (0, 1, 3):
        assert abs(sum((1 - a) ** 2 * a ** (j + z) * a ** j for j in range(N * 4)) - c * a ** z) < 1e-12
    # the closed form of the tail, and the chance of 41 or more when 41 is true
    assert abs(sum(c * a ** z for z in range(10, N * 2)) * 2 - 2 * a ** 10 / (1 + a)) < 1e-12
    assert abs(sum(c * a ** z for z in range(0, N * 2)) - g["side"]) < 1e-12
    print(f"eps={eps:.4f}: e^eps={exp(eps):.3f} average error {g['mean_abs']:.3f} (1/eps = {1 / eps:.2f}), sd {g['sd']:.3f}, "
          f"off by 10 or more {float(2 * a ** 10 / (1 + a)):.4f}, off by t or more for 1%: t = {math.ceil(ln(2 / (1 + a) / 0.01) / eps)}, Pr[41 or more | 41] = {g['side']:.4f}, "
          f"error 1 or less {float(c * (1 + 2 * a)):.3f}")

head("Everyone lies alone, or one trusted party adds noise")
for n, eps in ((120, ln(3)), (1_000_000, 1.0)):
    assert abs(local_sd(n, eps) / geo(eps)["sd"] - sqrt(n / 2)) < 1e-6 * sqrt(n)
    print(f"n={n:,} eps={eps:.3f}: own coin sd {local_sd(n, eps):.1f}, noise on the total sd {geo(eps)['sd']:.2f}, ratio {local_sd(n, eps) / geo(eps)['sd']:.0f}")
print(f"at 1,000,000: {local_sd(1e6, 1) / 1e6 * 100:.2f} percentage points")

head("The Laplace density with the same two properties")
eps = 0.5
f = lambda x: eps / 2 * exp(-eps * abs(x))
print("area", round(2 * quad(f, 0, np.inf)[0], 9), " mean |x|", round(2 * quad(lambda x: x * f(x), 0, np.inf)[0], 6), " Pr[|x|>t] = e^-eps t at 10:", round(2 * quad(f, 10, np.inf)[0], 6), round(exp(-5), 6))

# ------------------------------------------------------------------ the printed code
head("private_count.py, exactly and by running it")
for g in (Fraction(1, 2), Fraction(1, 10), Fraction(1)):
    # Pr[k passes j] = g^j / j!, so odd k has chance sum (-1)^j g^j/j!
    total, reach = Fraction(0), Fraction(1)
    for k in range(1, 40):
        stop = reach * (1 - g / k)
        if k % 2:
            total += stop
        reach *= g / k
    print(f"coin_exp({g}): chance {float(total):.15f}, e^-g {exp(-g):.15f}")
random.seed(5)
private_count.randbelow = random.randrange  # a repeatable source for this test only
for g in (Fraction(1), Fraction(3, 2), Fraction(2), Fraction(3)):
    hits = sum(private_count.coin_exp(g) for _ in range(100_000)) / 100_000
    assert abs(hits - exp(-g)) < 4 * sqrt(exp(-g) * (1 - exp(-g)) / 100_000)
    print(f"coin_exp({g}) by running it 100,000 times: {hits:.4f}, e^-g {exp(-g):.4f}")
draws = np.array([private_count.private_count(41, Fraction(1, 2)) for _ in range(200_000)]) - 41
g = geo(0.5)
chi = 0
for z in range(-8, 9):
    e = 200_000 * g["c"] * exp(-0.5 * abs(z))
    chi += ((draws == z).sum() - e) ** 2 / e
print(f"200,000 draws at eps 1/2: mean {draws.mean():.3f}, average error {abs(draws).mean():.3f} (exact {g['mean_abs']:.3f}), chi-square over 17 values {chi:.1f}")

# ------------------------------------------------------------------ what an observer concludes
head("Any observer: the likelihood ratio stays within e^eps, and within e^eps of what it is with a no in place of her record")
rnd = np.random.default_rng(2)
worst1 = worst2 = 0
eps = 0.5
g = geo(eps)
pm = lambda s, count: g["c"] * np.exp(-eps * np.abs(s - count))
for _ in range(4000):
    counts = np.arange(0, 7)
    w = rnd.dirichlet(np.full(7, 0.2))
    w1, w0 = rnd.dirichlet(np.full(7, 0.2)), rnd.dirichlet(np.full(7, 0.2))
    for s in range(-3, 11):
        r = (w * pm(s, counts + 1)).sum() / (w * pm(s, counts)).sum()
        worst1 = max(worst1, abs(ln(r)))
        with_her = (w1 * pm(s, counts + 1)).sum() / (w0 * pm(s, counts)).sum()
        without = (w1 * pm(s, counts)).sum() / (w0 * pm(s, counts)).sum()
        worst2 = max(worst2, abs(ln(with_her / without)))
print(f"eps {eps}: largest |ln ratio| {worst1:.4f}; largest shift against the count without her {worst2:.4f} (limit {eps})")

head("A report of 117 when she is one of 120, and the observer doesn't know what share earns over")
# "without": her record is replaced by a no whatever she earns, so the printed number is the others' total and noise
# share uniform on 0..1; given it, everyone independently. So the others' total R is Beta-binomial with one extra success or failure.
R = np.arange(0, 120)
w1 = (R + 1) * 2 / (120 * 121)       # Pr[R others | she is over]: weight of R given one yes
w0 = (120 - R) * 2 / (120 * 121)
assert abs(w1.sum() - 1) < 1e-12 and abs(w0.sum() - 1) < 1e-12
s = 117
r_with = (w1 * pm(s, R + 1)).sum() / (w0 * pm(s, R)).sum()
r_without = (w1 * pm(s, R)).sum() / (w0 * pm(s, R)).sum()
print(f"eps 0.5: from 50% to {r_with / (1 + r_with):.4f} with her record, {r_without / (1 + r_without):.4f} with a no in its place; ratios {r_with:.1f}, {r_without:.1f}, quotient {r_with / r_without:.3f}")
prior = np.linspace(0, 1, 200001)
sim_sh = rnd.random(4_000_000)
she = rnd.random(4_000_000) < sim_sh
oth = rnd.binomial(119, sim_sh)
z = rnd.geometric(1 - exp(-eps), 4_000_000) - rnd.geometric(1 - exp(-eps), 4_000_000)
hit = oth + she + z == s
hit2 = oth + z == s
print(f"simulated: {she[hit].mean():.4f} (n={hit.sum()}), without {she[hit2].mean():.4f}")

# ------------------------------------------------------------------ one coin makes any private answer
head("The coin inside: P and Q within e^eps of each other are mixtures of the same two distributions")
bad = 0
for _ in range(3000):
    eps = rnd.uniform(0.05, 2)
    q = rnd.dirichlet(np.ones(6))
    # a random P within the limits: move towards random ratios, keep the sum
    lo, hi = q * exp(-eps), q * exp(eps)
    P = lo + (hi - lo) * rnd.random(6)
    for _ in range(200):
        P = np.clip(P / P.sum(), lo, hi)
    if abs(P.sum() - 1) > 1e-10:
        continue
    e = exp(eps)
    R1, R0 = (e * P - q) / (e - 1), (e * q - P) / (e - 1)
    ok = R1.min() > -1e-9 and R0.min() > -1e-9 and abs(R1.sum() - 1) < 1e-8 and np.allclose((e * R1 + R0) / (1 + e), P) and np.allclose((R1 + e * R0) / (1 + e), q)
    bad += not ok
print("random pairs that fail:", bad)
for eps in (0.5,):
    a, e = exp(-eps), exp(eps)
    zz = np.arange(-60, 142)
    P, Q = pm(zz, 41), pm(zz, 40)
    R1, R0 = (e * P - Q) / (e - 1), (e * Q - P) / (e - 1)
    print("for the noisy count, R1 on 40 and below:", round(R1[zz <= 40].sum(), 12), " R0 on 41 and above:", round(R0[zz >= 41].sum(), 12))

# ------------------------------------------------------------------ asking again
head("k answers: evidence eps(2B-k), B binomial(k, p)")


def right(k, eps):
    """A guess by the majority, a tie decided by a fair coin."""
    p = belief(eps)
    return binom.sf(k / 2, k, p) + (0.5 * binom.pmf(k // 2, k, p) if k % 2 == 0 else 0)


for eps in (0.1, 0.5, 1.0):
    k = next(k for k in range(1, 5000, 2) if right(k, eps) >= 0.95)
    print(f"eps {eps}: one answer right {belief(eps):.4f}; 95% right from k = {k}; normal estimate (2*1.645/eps)^2 = {(2 * 1.645 / eps) ** 2:.0f}")
for k, eps in ((10, 0.5), (10, 1.0), (100, 0.5), (100, 0.1)):
    print(f"k={k} eps={eps}: right {right(k, eps):.4f}")
print("averaging: 100 noisy counts at eps 0.5, sd of the average", round(geo(0.5)["sd"] / 10, 3), "; Pr[|average error| < 1/2] by simulation:",
      round(float((np.abs((rnd.geometric(1 - exp(-.5), (200000, 100)) - rnd.geometric(1 - exp(-.5), (200000, 100))).mean(1)) < .5).mean()), 4))

head("Three limits on the evidence after k answers")


def hoeffding(k, eps, delta):
    return k * eps * math.tanh(eps / 2) + eps * sqrt(2 * k * ln(1 / delta))


def exact_tail(k, eps, delta):
    """Smallest value v = eps(2b-k) with Pr[evidence > v] <= delta."""
    p = belief(eps)
    b = next(b for b in range(k + 1) if binom.sf(b, k, p) <= delta)
    return eps * (2 * b - k)


def exact_eps(k, eps, delta):
    """Smallest E with Pr1[S] <= e^E Pr0[S] + delta for all S (Kairouz, Oh and Viswanath)."""
    p = belief(eps)
    b = np.arange(k + 1)
    P, Q = binom.pmf(b, k, p), binom.pmf(b, k, 1 - p)
    need = lambda E: np.maximum(P - np.exp(E) * Q, 0).sum() - delta
    return brentq(need, 0, k * eps + 1) if need(0) > 0 else 0.0


for k, eps in ((100, 0.1), (1000, 0.1), (100, 0.5), (1000, 0.01)):
    p = belief(eps)
    mean, sd = k * eps * (2 * p - 1), 2 * eps * sqrt(k * p * (1 - p))
    h, x, d = (F(k, eps, 1e-6) for F in (hoeffding, exact_tail, exact_eps))
    print(f"k={k} eps={eps}: sum {k * eps:.2f}, mean {mean:.3f} (k eps^2/2 = {k * eps * eps / 2:.3f}), sd {sd:.3f}, Hoeffding {h:.2f}, exact tail {x:.2f}, exact (eps, delta) {d:.2f}; "
          f"factors e^sum {exp(k * eps):.3g}, e^mean {exp(mean):.2f}, e^H {exp(h):.0f}; beliefs from even: {belief(k * eps):.6f} {belief(h):.4f} {belief(mean):.3f}; right {right(k, eps):.3f}")
print(f"k=100 eps=0.1: chance that L is at most 0.4: {binom.cdf(52, 100, belief(0.1)):.4f}, at most 0.6: {binom.cdf(53, 100, belief(0.1)):.4f}, above the bound 5.76: {binom.sf(math.floor((hoeffding(100, 0.1, 1e-6) / 0.1 + 100) / 2), 100, belief(0.1)):.1e}")
for k, eps in ((1, 0.1), (10, 1.0), (100, 0.1)):
    b = next(b for b in range(k + 1) if binom.cdf(b, k, belief(eps)) >= 0.5)
    L = eps * (2 * b - k)
    print(f"k={k} eps={eps}: the least L that at least half stay at or below: {L:.1f}, factor {exp(L):.3g}, belief {belief(L):.3f}, chance {binom.cdf(b, k, belief(eps)):.4f}")
print(f"the first term is the larger while k eps^2 < 8 ln(1/delta) = {8 * ln(1e6):.1f}")
assert all((e * sqrt(2 * k * ln(1e6)) > k * e * e / 2) == (k * e * e < 8 * ln(1e6)) for k in (10, 1000, 10**5, 10**7) for e in (.01, .1, .5, 1))
print("eps 0.1, delta 1e-6: Hoeffding is below the sum from k =", next(k for k in range(1, 1000) if hoeffding(k, 0.1, 1e-6) < k * 0.1))
print("Dwork and Roth theorem 3.20's second term at k=100, eps=0.1:", round(100 * 0.1 * (exp(0.1) - 1), 3), " ours:", round(100 * 0.1 * math.tanh(0.05), 3))
for k, eps, d in ((100, .1, 1e-6), (50, .5, 1e-3), (200, 1, 1e-6)):
    assert exact_eps(k, eps, d) <= hoeffding(k, eps, d) and exact_tail(k, eps, d) <= hoeffding(k, eps, d) + 1e-9
for eps in np.linspace(0.01, 5, 200):
    assert math.tanh(eps / 2) <= eps / 2

head("Normal noise: one answer with standard deviation s has evidence N(1/(2 s^2), 1/s^2)")


def gauss_delta(s, E):
    return norm.cdf(1 / (2 * s) - E * s) - exp(E) * norm.cdf(-1 / (2 * s) - E * s)


x = rnd.normal(0, 3, 2_000_000)
L = ((x + 1) ** 2 - x ** 2) / (2 * 9)
print(f"s=3: simulated mean {L.mean():.4f} sd {L.std():.4f}; formula {1 / 18:.4f} {1 / 3:.4f}")
s = brentq(lambda s: gauss_delta(s, 1) - 1e-6, 1, 20)
print(f"(1, 1e-6): s = {s:.2f}; k answers need sqrt(k) times that: 100 -> {10 * s:.1f}")

head("500 answers within (1, 1e-6): how much noise each needs")
solve = lambda f: brentq(lambda e: f(500, e, 1e-6) - 1, 1e-3, 0.05)
by_bound = brentq(lambda e: 500 * e * e / 2 + e * sqrt(1000 * ln(1e6)) - 1, 1e-4, 0.05)
print(f"by the bound: eps {by_bound:.4f} each, average error {geo(by_bound)['mean_abs']:.0f}; 2000 answers: eps {brentq(lambda e: 1000 * e * e + e * sqrt(4000 * ln(1e6)) - 1, 1e-4, 0.05):.4f}")
e = solve(exact_eps)
print(f"by exact accounting of the coins: eps {e:.4f}, average error {geo(e)['mean_abs']:.0f}; normal noise: sd {s * sqrt(500):.1f}, average error {s * sqrt(500) * sqrt(2 / math.pi):.0f}")

head("One randomized reply from each of 120 people at eps 1, and 500 random halves counted from the replies")
q = belief(1)
truth = np.r_[np.ones(41), np.zeros(79)]
errs = []
for _ in range(400):
    replies = np.where(rnd.random(120) < q, truth, 1 - truth)
    halves = rnd.random((500, 120)) < 0.5
    errs.append(halves @ ((replies - (1 - q)) / (2 * q - 1)) - halves @ truth)
errs = np.array(errs)
print(f"reply true {q:.3f}; error of one answer: sd {errs.std():.2f} (sqrt(60)/(2 sinh 1/2) = {sqrt(60) / (2 * math.sinh(0.5)):.2f}), average size {abs(errs).mean():.1f} (400 surveys)")
print(f"half of a million people: sd {sqrt(500_000) / (2 * math.sinh(0.5)):.0f}, average size {sqrt(500_000) / (2 * math.sinh(0.5)) * sqrt(2 / math.pi):.0f}")

head("The 2020 census")
E = 17.14 + 2.47
print(f"17.14 + 2.47 = {E:.2f}; e^19.61 = {exp(19.61):.4g}; one in a million becomes {1e-6 * exp(19.61) / (1 + 1e-6 * exp(19.61)):.4f}")
rho = 2.63
print(f"persons only, rho 2.56: guess right {norm.cdf(sqrt(2 * 2.56) / 2):.3f}")
print(f"rho 2.63: average evidence at most a factor {exp(rho):.1f}; if normal: sd {sqrt(2 * rho):.2f}, guess right from even odds {norm.cdf(sqrt(2 * rho) / 2):.3f}")
s = 1 / sqrt(2 * rho)
print("one normal answer with that rho: smallest eps at delta 1e-10:", round(brentq(lambda E: norm.cdf(sqrt(2 * rho) / 2 - E / sqrt(2 * rho)) - math.exp(E) * norm.cdf(-sqrt(2 * rho) / 2 - E / sqrt(2 * rho)) - 1e-10, 5, 30), 2),
      "; one in a million at the average factor:", f"{1e-6 * exp(rho):.1e}")

print(f"Wikimedia: 365 days at 0.015 a day: {365 * 0.015:.3f}, against the census's {365 * 0.015 / 2.63:.2f} times")

# ------------------------------------------------------------------ reconstruction
head("Reconstruction: 120 people, counts over random halves, integer noise")


def mulberry(seed):
    a = seed & 0xFFFFFFFF
    while True:
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF
        t = a
        t = ((t ^ (t >> 15)) * (t | 1)) & 0xFFFFFFFF
        t ^= (t + ((t ^ (t >> 7)) * (t | 61))) & 0xFFFFFFFF
        yield ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296


N, YES, PRIOR = 120, 41, 1 / 3


SECRETS = np.array([1.0] * YES + [0.0] * (N - YES))  # which 41 doesn't matter, the questions pick at random


def quantile(u, eps):
    """Integer noise from one uniform number, by adding up chances from the middle's lower side."""
    a = exp(-eps)
    if u < a / (1 + a):                       # negative: Pr[Z <= -m] = a^m/(1+a)
        return -math.floor(ln(u * (1 + a)) / -eps) if u > 0 else -10**9
    return max(0, math.ceil(ln((1 - u) * (1 + a)) / -eps - 1))


def attack(A, y, var):
    H = A.T @ A / var + np.eye(N) / (PRIOR * (1 - PRIOR))
    b = A.T @ (y - A @ np.full(N, PRIOR)) / var
    return PRIOR + np.linalg.solve(H, b)


def share(k, eps):
    """eps for each of k answers so that all together stay within (eps total 1, 1e-6), by the page's formula or by adding."""
    return max(1 / k, brentq(lambda e: hoeffding(k, e, 1e-6) - eps, 1e-9, 1))


# the noise function has the right chances
for eps in (0.5, 0.01):
    us = (np.arange(400000) + 0.5) / 400000
    zs = np.array([quantile(u, eps) for u in us])
    for z in (-3, -1, 0, 1, 2, 5):
        want = geo(eps)["c"] * exp(-eps * abs(z))
        assert abs((zs == z).mean() - want) < 1e-5, (eps, z, (zs == z).mean(), want)

KS = [0, 60, 120, 250, 500, 1000, 2000]
x = SECRETS
r = mulberry(310)  # of the seeds 300 to 419, the one closest to the averages over 60 offices below
rows, us = [], []
for _ in range(2000):
    rows.append([1.0 if next(r) < 0.5 else 0.0 for _ in range(N)])
    us.append(next(r))
A, us = np.array(rows), np.array(us)
ref["attack"] = []
for mode in ("each", "all"):
    for k in KS:
        if k:
            eps = 0.5 if mode == "each" else share(k, 1)
            y = A[:k] @ x + np.array([quantile(u, eps) for u in us[:k]])
            e = attack(A[:k], y, geo(eps)["sd"] ** 2)
        else:
            eps, e = 0, np.full(N, PRIOR)
        guess = e > 0.5
        row = dict(mode=mode, k=k, eps=eps, sd=geo(eps)["sd"] if k else 0, found=int((guess & (x == 1)).sum()), named=int((guess & (x == 0)).sum()), first=[float(v) for v in e[:5]])
        ref["attack"].append(row)
        print(f"figure, {mode}: k={k}: eps each {eps:.4f}, noise sd {row['sd']:.1f}, average error {geo(eps)['mean_abs'] if k else 0:.1f}, found {row['found']} of {YES}, wrongly named {row['named']}")


def many(k, eps, runs):
    f, w = [], []
    for _ in range(runs):
        A = (rnd.random((k, N)) < 0.5).astype(float)
        x = np.zeros(N)
        x[rnd.permutation(N)[:YES]] = 1
        q = 1 - exp(-eps)
        y = A @ x + rnd.geometric(q, k) - rnd.geometric(q, k)
        g = attack(A, y, geo(eps)["sd"] ** 2) > 0.5
        f.append((g & (x == 1)).sum())
        w.append((g & (x == 0)).sum())
    return np.mean(f), np.std(f) / sqrt(runs), np.mean(w), np.std(w) / sqrt(runs)


for k in (60, 120, 250, 500, 1000, 2000):
    a = many(k, 0.5, 60)
    b = many(k, share(k, 1), 60)
    print(f"60 offices, k={k}: eps 0.5 each: found {a[0]:.1f}+-{a[1]:.1f}, wrongly named {a[2]:.1f}+-{a[3]:.1f}; one budget: found {b[0]:.1f}+-{b[1]:.1f}, named {b[2]:.1f}+-{b[3]:.1f}")

head("Least squares: the error per person is about 2 s / sqrt(k - n)")
for k, s in ((500, 2.8), (1000, 2.8), (2000, 6)):
    errs = []
    for _ in range(20):
        A = (rnd.random((k, N)) < 0.5).astype(float)
        errs.append(np.linalg.lstsq(A, rnd.normal(0, s, k), rcond=None)[0])
    print(f"k={k}, s={s}: measured {np.std(errs):.3f}, formula {2 * s / sqrt(k - N):.3f}")

head("All subsets within E: no wrong candidate survives beyond 4E people (every candidate for n = 9)")
n = 9
subs = np.array([[i >> j & 1 for j in range(n)] for i in range(2 ** n)])
worst = {}
for E in (0.5, 1, 1.5):
    w = 0
    for t in (0, 0b101010101, 0b000011111, 511):
        x = subs[t]
        for trial in range(20):
            y = subs @ x + rnd.choice([-E, E], 2 ** n) if trial else subs @ x + np.where(subs @ (1 - 2 * x) > 0, E, -E)
            fits = np.abs(subs @ subs.T - y[:, None]).max(0) <= E + 1e-9
            assert fits[t]
            w = max(w, np.abs(subs[fits] - x).sum(1).max())
    worst[E] = int(w)
print("worst number of people wrong:", worst, " limit 4E:", {E: 4 * E for E in worst})

# ------------------------------------------------------------------ references for the fan
ref["binom"] = [dict(k=k, eps=e, right=right(k, e), hoeffding=hoeffding(k, e, 1e-6), tail=exact_tail(k, e, 1e-6), median=float(binom.median(k, belief(e)))) for k in (1, 2, 7, 50, 100, 200) for e in (0.05, 0.1, 0.5, 1.0)]
Path(__file__).with_name("reference.json").write_text(json.dumps(ref, indent=1) + "\n")
