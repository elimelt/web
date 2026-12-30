"""Checks every number in the solutions of the problems, in their order. Run: python3 check.py > check.txt
Each answer is worked out as on the page and once more another way: by going through all cases, by following
exact probabilities step by step, or by simulation (then with its standard error)."""
from collections import Counter
from fractions import Fraction as F
from itertools import combinations, permutations, product
from math import comb, exp, factorial, gcd, log, log2, pi, sqrt
import random
import numpy as np
from scipy import optimize, stats
from loops import count, in_triangle

rng = np.random.default_rng(312)
random.seed(312)
def title(n, words): print(f"\n{n}. {words}")
def say(*parts): print("  ", *parts)
def share(hits, n): return f"{hits / n:.4f} ± {sqrt(hits / n * (1 - hits / n) / n):.4f} (simulated)"

title(1, "Two threads, one log")
def orders(a, b, pick, so_far="", chance=F(1)):
    if a + b == 0: return {so_far: chance}
    out, p = {}, pick(a, b)
    if p > 0: out |= orders(a - 1, b, pick, so_far + "A", chance * p)
    if p < 1: out |= orders(a, b - 1, pick, so_far + "B", chance * (1 - p))
    return out
coin = orders(3, 3, lambda a, b: F(1, 2) if a and b else F(int(a > 0)))
left = orders(3, 3, lambda a, b: F(a, a + b))
say(len(coin), "orders, chances add up to", sum(coin.values()), "; AAABBB", coin["AAABBB"], " ABABAB", coin["ABABAB"])
say("smallest and largest with a coin", min(coin.values()), max(coin.values()), "; by lines left", set(map(str, left.values())))

title(2, "The password rule")
letters, digits, n = 2, 1, 4          # small: letters a b, digit 1, length 4, every run
runs = Counter()
both = "ab" + "1"
for l in "ab":
    for rest in product(both, repeat=n - 2):
        for order in permutations((l, "1", *rest)): runs["".join(order)] += 1
kinds = {(sum(c == "1" for c in w)): set() for w in runs}
for w, r in runs.items(): kinds[sum(c == "1" for c in w)].add(r)
say("small case, runs by number of digits d:", kinds, "= d (4 - d) 2! :", {d: d * (n - d) * 2 for d in kinds})
say("length 8: weights d(8-d)", [d * (8 - d) for d in range(1, 8)], " 16/7 =", round(16 / 7, 3))
bad = F(52**8 + 10**8, 62**8)
say("share without a letter or a digit", round(float(bad), 4))

title(3, "One lock, 24 jobs")
d = 10 / 3600
mu = 276 * (2 * d - d * d)
say("pairs 276, chance per pair", round(2 * d - d * d, 6), "mu", round(mu, 3), " 1-e^-mu", round(1 - exp(-mu), 4))
say("exact clash chance", round(1 - (1 - 23 * d) ** 24, 4), "; total time held", 24 * 10, "s of 3600")
t = np.sort(rng.random((400_000, 24)), axis=1)
say("simulated", share((np.diff(t, axis=1).min(axis=1) < d).sum(), len(t)))

title(4, "One key of a trillion")
say("2^40 =", 2**40, "; tries on average (N+1)/(K+1) = 2 to the", round(log2((2**128 + 1) / (2**40 + 1)), 6))
N, K = 12, 3
first = [min(s) for s in combinations(range(1, N + 1), K)]
say("small case, 3 keys of 12: mean place of the first", F(sum(first), len(first)), "=", F(N + 1, K + 1))

title(5, "Bisecting with a test that may pass")
say("after one pass, older half", F(1, 2) / (F(1, 2) + 1), "; after k passes", {k: str(F(1, 2**k + 1)) for k in (6, 7)}, [round(1 / (2**k + 1), 4) for k in (6, 7)])
bug = rng.integers(0, 1024, 1_000_000); passed = (bug >= 512) | (rng.random(len(bug)) < .5)
say("simulated", share((bug[passed] < 512).sum(), passed.sum()))

title(6, "Most crash reports come from the new version")
say("ratio in the reports", F(60, 40) / F(40, 60), "; divided by 2:", F(60, 40) / F(40, 60) / 2)
say("back: sessions 40/60, crash rates 1.125 r and r, reported 90% and 45%: share", F(40) * F(9, 8) * F(9, 10) / (F(40) * F(9, 8) * F(9, 10) + F(60) * F(45, 100)))

title(7, "One hash for two choices")
for m in (16, 12, 8, 5, 7):
    pairs = Counter((h % 12, h % m) for h in range(12 * m))
    per = {len({b for s, b in pairs if s == shard}) for shard in range(12)}
    say(f"m={m}: gcd {gcd(12, m)}, buckets used in each shard {per}, independent: {len(pairs) == 12 * m}")
say("h//12 mod 16 with h mod 12: all", len({(h % 12, h // 12 % 16) for h in range(192)}), "of 192 pairs")

title(8, "Somebody objects")
view = {}
for who in (None, 2, 3):
    seen = Counter()
    for k12, k13, k23 in product((0, 1), repeat=3):
        a1, a2, a3 = k12 ^ k13, k12 ^ k23 ^ (who == 2), k13 ^ k23 ^ (who == 3)
        assert a1 ^ a2 ^ a3 == (who is not None)
        seen[(k12, k13, a1, a2, a3)] += 1
    view[who] = seen
say("what reviewer 1 sees has the same distribution if 2 or 3 objects:", view[2] == view[3], "; if nobody does:", view[2] == view[None])

title(9, "A shuffled column")
def runs_mean(ms):
    n = sum(ms); return n - F(sum(m * (m - 1) for m in ms), n)
small = [1 + sum(a != b for a, b in zip(w, w[1:])) for w in permutations("aaabbcd")]
say("small case aaabbcd, all orders", F(sum(small), len(small)), "formula", runs_mean([3, 2, 1, 1]))
say("the column", float(runs_mean([900_000, 90_000, 10_000])), "; a rarer row has the common value on both sides", round(900_000 * 899_999 / (999_999 * 999_998), 4))

title(10, "Four backups a day")
say("average number that meet a busy minute", F(4 * 5, 24))
best = 0
for _ in range(300):                  # minutes of a day, 300 busy ones scattered at random
    busy = np.zeros(1440, bool); busy[rng.choice(1440, 300, replace=False)] = True
    best += any(not busy[(s + np.arange(4) * 360) % 1440].any() for s in range(360))
say("a free start exists in", best, "of 300 random days")

title(11, "Restarting without a meeting")
say("ring of 100:", F(100, 3))
small = [sum(p[i] < p[i - 1] and p[i] < p[(i + 1) % 6] for i in range(6)) for p in permutations(range(6))]
say("ring of 6, all orders", F(sum(small), len(small)))

title(12, "A cache entry that expires")
gaps = rng.exponential(1 / 3, 1_000_000); times = np.cumsum(gaps)
hits = 0; loaded = -9.0
for x in times:
    if x < loaded + 1: hits += 1
    else: loaded = x
say("fixed", 3 / 4, share(hits, len(times)), "; renewed", round(1 - exp(-3), 4), share((gaps < 1).sum(), len(gaps)), "; e^3 =", round(exp(3), 2))

title(13, "Two errors before three")
def before(p, a, b): return F(1) if a == 0 else F(0) if b == 0 else p * before(p, a - 1, b) + (1 - p) * before(p, a, b - 1)
for p in (F(1, 2), F(3, 4)):
    say("p", p, "step by step", before(p, 2, 3), "; at least 2 of 4", sum(comb(4, k) * p**k * (1 - p)**(4 - k) for k in (2, 3, 4)), round(float(before(p, 2, 3)), 4))

title(14, "Four crashes, then twelve")
total = lambda q: sum(comb(16, k) * q**k * (1 - q)**(16 - k) for k in range(12, 17))
say("12 or more of 16 in the second week", total(F(1, 2)), round(float(total(F(1, 2))), 4), "; with twice the traffic", round(float(total(F(2, 3))), 4))
for m in (4, 8):                      # from the two Poisson counts themselves, whatever their mean
    joint = [stats.poisson.pmf(16 - k, m) * stats.poisson.pmf(k, m) for k in range(17)]
    say(f"mean {m}: {sum(joint[12:]) / sum(joint):.4f}")
say("Poisson with mean 4 reaches 12:", round(stats.poisson.sf(11, 4), 6), "; ratio", round(float(total(F(1, 2))) / stats.poisson.sf(11, 4), 1))

title(15, "Three disks of ten")
ex, po = stats.binom.sf(2, 10, .01), stats.poisson.sf(2, .1)
say(f"exact {ex:.4g}, Poisson {po:.4g}, ratio {po / ex:.3f}; leading terms {comb(10, 3)}/1e6 and {1000 / 6:.1f}/1e6, ratio {comb(10, 3) / (1000 / 6):.2f}; Le Cam {10 * .01**2:.4g}")
tv = .5 * sum(abs(stats.binom.pmf(k, 10, .01) - stats.poisson.pmf(k, .1)) for k in range(40))
say(f"true distance {tv:.3g}; some group of 50 lost within 52 weeks {1 - (1 - ex) ** 2600:.4f}")

title(16, "Two clocks")
A, B = 3, 4
f = lambda b, r: sqrt((1 - b)**2 * A * A + b * b * B * B + 2 * b * (1 - b) * r * A * B)
for r in (0, .75, .9):
    o = optimize.minimize_scalar(f, args=(r,), bounds=(-3, 3), method="bounded", options={"xatol": 1e-10})
    say(f"r={r}: best share of B {o.x:.4f}, error {o.fun:.4f}")

title(17, "What makes the bill jump")
say("variance", 400 * 100, "+", 25 * 3600, "sd", round(sqrt(130_000), 1), "; without the first", sqrt(90_000), "; without the second", sqrt(40_000))
calls = np.maximum(np.rint(rng.normal(400, 60, 200_000)), 0)
bill = rng.gamma(calls * .25, 20)     # costs with mean 5 and sd 10 cents are gamma with shape 1/4
say("simulated sd", round(bill.std(), 1), "±", round(bill.std() / sqrt(2 * len(bill)), 1))

title(18, "A point in a triangle")
u, v = rng.random((2, 1_000_000)); x = 1 - np.sqrt(u); y = v * (1 - x)
say("share with x > 0.9: faulty 0.1, even", round(.1**2, 4), "; repaired", share((x > .9).sum(), len(x)))
say("repaired, share with y > 0.9 (same by symmetry)", share((y > .9).sum(), len(y)))
say("the printed program, x > 0.9:", share(sum(in_triangle()[0] > .9 for _ in range(200_000)), 200_000))

title(19, "What does this loop count?")
c = Counter(count(.05) for _ in range(300_000)); mu = log(20)
say("mean ln 20 =", round(mu, 4), "; simulated", round(sum(k * v for k, v in c.items()) / 300_000, 4), "±", round(sqrt(mu / 300_000), 4))
say("chances 0..5", [round(c[k] / 300_000, 4) for k in range(6)], "Poisson", [round(float(stats.poisson.pmf(k, mu)), 4) for k in range(6)])

title(20, "A million rounded amounts")
say("sd in dollars", round(1000 / sqrt(12) / 100, 3), "; 1.96 of them", round(19.6 / sqrt(12), 3), "; worst", 1e6 * .005)
err = np.array([0, -.1, -.2, -.3, -.4, .5, .4, .3, .2, .1])
say("half up: mean", err.mean(), "cents, sd", round(err.std(), 4), "; in total $", err.mean() * 1e4, "±", round(1.96 * err.std() * 10, 2))
sims = rng.multinomial(1_000_000, [.1] * 10, 20_000) @ err / 100
say("simulated totals: mean", round(sims.mean(), 2), "sd", round(sims.std(), 3))

title(21, "A sum that stays flat")
sums = Counter(sum(b << k for k, b in enumerate(bits)) for bits in product((0, 1), repeat=10))
say("10 coins:", len(sums), "sums, each from", set(sums.values()), "run; share of the largest part", round(4**31 * 3 / (4**32 - 1), 6))
n = 32; dist = np.array([1.0])
for k in range(1, n + 1):
    new = np.zeros(len(dist) + k); new[:len(dist)] += dist / 2; new[k:] += dist / 2; dist = new
s2 = sum(k * k for k in range(1, n + 1)) / 4; m = n * (n + 1) / 4
cdf = np.cumsum(dist); z = (np.arange(len(dist)) + .5 - m) / sqrt(s2)
say("weights 1 to 32: share of the largest part", round(n * n / 4 / s2, 4), "; furthest from normal", round(abs(cdf - stats.norm.cdf(z)).max(), 5))
g = (np.linspace(0, 1, 100_001) - .5) * sqrt(12)
say("flat against normal, furthest", round(abs(np.linspace(0, 1, 100_001) - stats.norm.cdf(g)).max(), 4))

title(22, "Nothing is faster than 30 ms")
say("line through 30 and 130:", F(40 - 30, 100), "; through 0:", round(40 / 130, 4), "; reached by 90% at 30 and 10% at 130, mean", .9 * 30 + .1 * 130)

title(23, "One percent or two")
D = lambda q, p: q * log(q / p) + (1 - q) * log((1 - q) / (1 - p))
L = log(1000)
say("Hoeffding", L / (2 * .005**2), "; D from both sides at 1.5%", D(.015, .01), D(.015, .02), "; n", L / D(.015, .01), L / D(.015, .02))
t = log(.99 / .98) / log(2 * .99 / .98)
say("level with equal D", round(t, 6), D(t, .01), D(t, .02), "; n", L / D(t, .01))
def ok(n):
    c = int(stats.binom.isf(.001, n, .01)) + 1        # smallest alarm count with false alarms at most 1/1000
    while stats.binom.sf(c - 1, n, .01) > .001: c += 1
    return stats.binom.cdf(c - 1, n, .02) <= .001, c
n = 4000
while not all(ok(n + j)[0] for j in range(60)): n += 1
say("exact: from n =", n, "on (checked 60 further), alarm at", ok(n)[1], "errors; first n that works", next(k for k in range(3000, 20000) if ok(k)[0]))

title(24, "Who is in the average?")
for k in (50, 500):
    inside, outside = [], []
    for _ in range(60):
        U = rng.normal(size=(k + 200, 768)); U /= np.linalg.norm(U, axis=1)[:, None]
        a = U[:k].mean(0); a /= np.linalg.norm(a); s = U @ a
        inside += list(s[:k]); outside += list(s[k:])
    half = .5 / sqrt(k)
    say(f"k={k}: 1/sqrt k {1 / sqrt(k):.4f}, inside {np.mean(inside):.4f} sd {np.std(inside):.4f}, outside {np.mean(outside):.4f} sd {np.std(outside):.4f}; wrong at the middle: inside {np.mean(np.array(inside) < half):.4f} outside {np.mean(np.array(outside) > half):.4f}, normal {stats.norm.cdf(-half * sqrt(768)):.4f}")

title(25, "Fingerprints of pictures")
near = lambda b, d: sum(comb(b, i) for i in range(d + 1)) / 2**b
p = near(64, 10); pairs = comb(10**6, 2)
say(f"64 bits, up to 10: {p:.4g}; one new picture {1e6 * p:.4g}; pairs {pairs:.4g} -> {pairs * p:.5g}")
say(f"128 bits, up to 20: {near(128, 20):.4g}; pairs {pairs * near(128, 20):.4g}; standard deviations below the mean: {22 / 4:.2f}, {44 / sqrt(32):.2f}")

title(26, "Which step was slow?")
x = rng.normal(0, 3, 40_000_000); y = rng.normal(0, 4, 40_000_000); on = abs(x + y - 12) < .1
say("25 over: shares", 25 * 9 / 25, 25 * 16 / 25, "; checked at 12 over, expected 4.32 and 7.68:", round(x[on].mean(), 3), round(y[on].mean(), 3), "sd", round(x[on].std(), 3), "±", round(x[on].std() / sqrt(on.sum()), 3))
say("by average length", round(25 * 50 / 70, 1), "; chance of 25 or more over", stats.norm.sf(5))

title(27, "A longer block with a lower alarm")
for n, a in ((1000, 100), (2000, 180)):
    say(f"n={n}, alarm at {a}: exponent {n * D(a / n, .05):.2f}, bound {exp(-n * D(a / n, .05)):.3g}, exact {stats.binom.sf(a - 1, n, .05):.3g}; seen at 10%: {stats.binom.sf(a - 1, n, .1):.4f}")
say("ratio of false alarms", round(stats.binom.sf(99, 1000, .05) / stats.binom.sf(179, 2000, .05)), "; at least one of two short blocks sees it", round(1 - stats.binom.cdf(99, 1000, .1)**2, 4))

title(28, "Ten requests that never came back")
ll = lambda m: -30 * log(m) - 110 / m - 10 * 10 / m
o = optimize.minimize_scalar(lambda m: -ll(m), bounds=(1, 50), method="bounded", options={"xatol": 1e-9})
say("best mean", round(o.x, 5), "= 210/30; dropped", round(110 / 30, 3), "; counted as 10 s", 210 / 40)
for m in (7, 11 / 3): say(f"mean {m:.2f}: expected to pass 10 s, of 40: {40 * exp(-10 / m):.2f}; 10 or more: {stats.binom.sf(9, 40, exp(-10 / m)):.2g}")

title(29, "How many commits to a test run")
info = lambda g, p: g * g * (1 - p)**(g - 2) / (1 - (1 - p)**g)
p = .01; g = max(range(1, 2000), key=lambda g: info(g, p))
x = optimize.brentq(lambda x: 2 * (1 - exp(-x)) - x, 1, 2)
say("root of 2(1-e^-x) = x:", round(x, 4), "red share", round(1 - exp(-x), 4), "x^2/(e^x-1)", round(x * x / (exp(x) - 1), 4))
say("best g at 1%:", g, "red share", round(1 - .99**g, 4), "; information against single runs", round(info(g, p) / info(1, p), 1))
say("standard error of 100 runs, as a share of p:", round(1 / sqrt(100 * info(g, p)) / p, 4), "; single runs", round(1 / sqrt(100 * info(1, p)) / p, 4))
red = rng.binomial(100, 1 - .99**g, 200_000); red = red[red < 100]; est = 1 - (1 - red / 100)**(1 / g)
say("simulated", round(est.std() / p, 4), "mean", round(est.mean() / p, 4))
say("if p is really 2% or 0.5%: information against the best g then", [round(info(g, q) / max(info(k, q) for k in range(1, 3000)), 3) for q in (.02, .005)], "red", [round(1 - (1 - q)**g, 3) for q in (.02, .005)])

title(30, "As long again")
s = rng.random(4_000_000); a = rng.binomial(99, s); b = rng.binomial(99, s)
say(F(100, 199), round(100 / 199, 4), share((b[a == 99] == 99).sum(), (a == 99).sum()))

say("n passes, then n more", {n: str(F(n + 1, 2 * n + 1)) for n in (1, 5, 99)})

title(31, "Is there a difference at all?")
def odds(kA, nA, kB, nB):
    same = F(comb(nA, kA) * comb(nB, kB), comb(nA + nB, kA + kB) * (nA + nB + 1))
    return same, F(1, (nA + 1) * (nB + 1)), same * (nA + 1) * (nB + 1)
for case in ((3, 20, 1, 4), (30, 200, 10, 40), (300, 2000, 100, 400)):
    s, d, r = odds(*case); say(case, f"same {float(s):.4g} different {float(d):.4g} ratio {float(r):.4g} chance of the same rate, from even odds {float(r / (r + 1)):.4g}")
q = rng.random(2_000_000); s1 = ((rng.binomial(20, q) == 3) & (rng.binomial(4, q) == 1)).mean()
say("simulated, same rate:", round(s1, 5), "±", round(sqrt(s1 / 2e6), 5))

title(32, "The price of a dud")
for n in (10_000, 100_000):
    dist = np.zeros(400); dist[0] = 1; q = .85 ** np.arange(1, 401)   # exact: views so far
    for _ in range(n): moved = dist * q; dist = dist - moved; dist[1:] += moved[:-1]
    mean = (dist * np.arange(400)).sum()
    say(f"n={n}: mean views {mean:.2f}, sd {sqrt((dist * np.arange(400)**2).sum() - mean**2):.2f}; waits add up to n at", round(log(1 + n * .15) / -log(.85), 2), "; ln n / D =", round(log(n) / -log(.85), 2))
say("D =", round(-log(.85), 4), "; per factor of ten", round(log(10) / -log(.85), 2))

title(33, "Gossip")
def star(leaves, push):
    # unknown: chance that all end with A, from (hub, leaves with A); solved as a linear system
    n = leaves + 1; idx = {(h, a): i for i, (h, a) in enumerate(product((0, 1), range(leaves + 1)))}
    M, rhs = np.eye(len(idx)), np.zeros(len(idx))
    for (h, a), i in idx.items():
        if h == 0 and a == 0: continue
        if h == 1 and a == leaves: rhs[i] = 1; continue
        move = {}
        def add(state, chance): move[state] = move.get(state, 0) + chance
        fA = a / leaves
        if push:                      # the chosen machine overwrites a random neighbour
            add((1, a), a / n); add((0, a), (leaves - a) / n)
            add((h, a + 1 if h else a), (1 - fA) / n); add((h, a if h else a - 1), fA / n)
        else:                         # the chosen machine copies a random neighbour
            add((1, a), fA / n); add((0, a), (1 - fA) / n)
            add((h, a + 1 if h else a), (leaves - a) / n); add((h, a if h else a - 1), a / n)
        for s, c in move.items():
            if c > 0: M[i, idx[s]] -= c
    return np.linalg.solve(M, rhs)[idx[(1, 0)]]
say("hub alone has the new version, 99 leaves: pull", round(star(99, False), 6), " push 1 in", round(1 / star(99, True), 2), "=", 99 * 99 + 1)

title(34, "Three teams, one claim")
say("product", 4 * .5 * 15, "bound", F(1, 30), "; average", 19.5 / 3, "bound", round(3 / 19.5, 3), "; best of three", F(3, 15))

title(35, "Used last, listed first")
p = [F(1, 2), F(1, 4), F(1, 8), F(1, 8)]
formula = 1 + 2 * sum(a * b / (a + b) for a, b in combinations(p, 2))
P = np.zeros((24, 24)); st = list(permutations(range(4))); at = {s: i for i, s in enumerate(st)}
for s in st:
    for k in range(4): P[at[s], at[(k, *[j for j in s if j != k])]] += float(p[k])
v = np.full(24, 1 / 24)
for _ in range(500): v = v @ P
walk = sum(v[at[s]] * sum(float(p[k]) * (s.index(k) + 1) for k in range(4)) for s in st)
say("formula", formula, round(float(formula), 4), "; from the chain", round(walk, 4), "; best fixed order", sum((i + 1) * x for i, x in enumerate(p)), float(sum((i + 1) * x for i, x in enumerate(p))))

title(36, "Scrambling a register")
say("64 H_64 =", round(64 * sum(1 / k for k in range(1, 65)), 1), "; bound after 400 and 600 steps", round(64 * (63 / 64)**400, 4), round(64 * (63 / 64)**600, 4), "; below 1% from step", next(t for t in range(2000) if 64 * (63 / 64)**t < .01))
B = np.zeros(65); B[0] = 1; u = np.array([comb(64, k) for k in range(65)]) / 2**64
k = np.arange(65); below = False
for step in range(1, 601):
    half = B / 2; B = half.copy()     # the chosen bit keeps its value half of the time, else it turns
    B[1:] += (half * (64 - k) / 64)[:-1]; B[:-1] += (half * k / 64)[1:]
    if not below and .5 * abs(B - u).sum() < .01: below = True; say("exact distance first below 1% after step", step)
    if step in (200, 400, 600): say("exact distance after", step, "steps", f"{.5 * abs(B - u).sum():.3g}")

title(37, "A fair crawl")
# links per note, from the 1,393 links between 316 notes of this site used in the part on Markov chains
DEGREES = {1: 3, 2: 11, 3: 7, 4: 18, 5: 28, 6: 35, 7: 32, 8: 33, 9: 36, 10: 25, 11: 24, 12: 13, 13: 11, 14: 10,
           15: 7, 16: 6, 17: 4, 18: 3, 19: 2, 20: 2, 23: 1, 24: 1, 25: 3, 30: 1}
n, ends = sum(DEGREES.values()), sum(d * c for d, c in DEGREES.items())
say(n, "notes", ends // 2, "links; average", round(ends / n, 2), "; on the walk", round(sum(d * d * c for d, c in DEGREES.items()) / ends, 2))
A = np.zeros((7, 7))                  # the rule on a small network with 1 to 6 links per place
for i, j in ((0, 1), (0, 2), (0, 3), (0, 4), (0, 5), (0, 6), (1, 2), (3, 4), (4, 5)): A[i, j] = A[j, i] = 1
deg = A.sum(1); P = A / deg[:, None] * np.minimum(1, deg[:, None] / deg[None, :]); P += np.diag(1 - P.sum(1))
v = np.eye(7)[0]
for _ in range(2000): v = v @ P
say("small network, links", deg.astype(int), "shares with the rule", v.round(4))
v = np.eye(7)[0]
for _ in range(2000): v = v @ (A / deg[:, None])
say("without it", v.round(4), "links / 18", (deg / 18).round(4))

title(38, "Two small changes to a sampler")
s, visits, moves = 0, Counter(), Counter()
for _ in range(400_000):              # state 0 is nine times likelier than state 1
    if s == 1 or rng.random() < 1 / 9: s = 1 - s; moves[s] += 1
    visits[s] += 1
say("all tries: share of the likelier", round(visits[0] / sum(visits.values()), 3), "; accepted moves only", round(moves[0] / sum(moves.values()), 3), "; worse with 1/10:", F(10, 11))
P = np.zeros((4, 4))
for i in range(4):                    # four states in a row, each better than the one before
    if i < 3: P[i, i + 1] = .5
    if i > 0: P[i, i - 1] = .05
    P[i, i] = 1 - P[i].sum()
v = np.full(4, .25)
for _ in range(5000): v = v @ P
say("a row of four", (v / v[0]).round(3))

title(39, "What a histogram costs")
say("counts of 'over 20' ... 'over 90':", len(range(20, 91, 10)), "; variance of one noisy count at 1/2:", round(2 * exp(-.5) / (1 - exp(-.5))**2, 3), "sd", round(sqrt(2 * exp(-.5)) / (1 - exp(-.5)), 3))
sd = lambda e: sqrt(2 * exp(-e)) / (1 - exp(-e))
say("eight added up, sd", round(sqrt(8) * sd(.5), 2), "; each count with noise for 1/8, sd", round(sd(1 / 8), 2))
say("one changed record: counts moved in the table", max(sum((a == g) != (b == g) for g in range(9)) for a in range(9) for b in range(9)), ", of the eight", max(sum((a >= t) != (b >= t) for t in range(1, 9)) for a in range(9) for b in range(9)))

title(40, "Terms that only one person typed")
for tau in (14, 15): say(f"print from {tau}: chance that 1 + Z reaches it {exp(-(tau - 1)) / (1 + exp(-1)):.4g}; summed", f"{sum((1 - exp(-1)) / (1 + exp(-1)) * exp(-z) for z in range(tau - 1, 200)):.4g}")
