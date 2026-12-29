"""Every computed number in the note, and the reference values for its figure.

X = failures among 1,000 independent requests that each fail with probability
0.05; the pager goes off at 100. SciPy gives the exact tails; every average is
a plain sum over the distribution, not the closed form the figure uses.

Run:  python tail_bounds.py curve-bounds.json > tail-bounds.txt
"""
import json, math, sys
import numpy as np
from scipy.stats import binom, norm
from scipy.special import logsumexp

N, P, A = 1000, 0.05, 100
x = np.arange(N + 1)
logp = binom.logpmf(x, N, P)
mu, var = N * P, N * P * (1 - P)


def average(log_f):
    """E[f(X)], and the mean of X after each probability is multiplied by f."""
    w = logp + log_f
    total = logsumexp(w)
    return math.exp(total), float(np.sum(x * np.exp(w - total)))


def curve(family, v):
    with np.errstate(divide="ignore"):
        if family == "line":
            return np.log(1 + v / 100 * (x - A))
        if family == "parabola":
            return 2 * np.log(np.abs((x - v) / (A - v)))
        return v * (x - A)


def kl(q, p):
    return q * math.log(q / p) + (1 - q) * math.log((1 - q) / (1 - p))


exact = binom.sf(A - 1, N, P)
best = math.log(19 / 9)
print("P(X >= 100), exact", exact)
print("line x/100", average(curve("line", 1)))
print("parabola, bottom at 50", average(curve("parabola", 50)))
print("parabola, best bottom", 50 - var / 50, average(curve("parabola", 50 - var / 50)))
for k in (0.25, 0.5, 1, 1.5, 2):
    print(f"exponential, s = {k} x ln(19/9) = {k * best:.4f}", average(curve("exponential", k * best)))
print("best exponential / exact", average(curve("exponential", best))[0] / exact)
print("(x/100)^k, best k", min((math.exp(logsumexp(logp[1:] + k * np.log(x[1:] / A))), k) for k in range(1, 200)))
print("Hoeffding", math.exp(-2 * 50**2 / N))
print("Bernstein, b = 1", math.exp(-50**2 / (2 * (var + 50 / 3))))
print("normal approximation", norm.sf(50 / math.sqrt(var)), "ratio", exact / norm.sf(50 / math.sqrt(var)))
weight, chance = math.exp(1.5 * 90), math.exp(logp[190])
print(f"190 failures at s = 1.5: count for {weight:.3g}, chance {chance:.3g}, add {weight * chance:.0f} to the bound of {average(curve('exponential', 1.5))[0]:.0f}")

print("\nTen times the traffic, alert at 1,000 of 10,000")
print("Markov 0.5, Chebyshev", 10 * var / 500**2, "Chernoff log10", -10000 * kl(0.1, 0.05) / math.log(10))
print("One shared cause, all 1,000 fail with probability 0.05: true value over the parabola's bound", 0.05 / 0.019,
      "over the exponential's", 0.05 / average(curve("exponential", best))[0])

print("\nSamples for a mean in [0, 1] within 0.01")
for conf, e in ((0.95, 0.01), (0.999, 0.01), (0.95, 0.005)):
    print(conf, e, "Hoeffding", math.ceil(math.log(2 / (1 - conf)) / (2 * e * e)))
print("Chebyshev", 1 / (4 * 0.05 * 0.01**2), "normal", norm.isf(0.025) ** 2 / 4 / 0.01**2)


def off(n, p, e):
    """Probability that the average of n yes/no values is off by e or more."""
    return binom.cdf(math.floor(n * (p - e) + 1e-9), n, p) + binom.sf(math.ceil(n * (p + e) - 1e-9) - 1, n, p)


bad = [n for n in range(9000, 18446) if off(n, 0.5, 0.01) > 0.05]
print("fair coin: last n that misses 95%", max(bad), "; at 9,604 off with probability", off(9604, 0.5, 0.01), "; at 18,445 off with probability", off(18445, 0.5, 0.01))
print("rate at most 1%, within 0.2 points: Hoeffding", math.ceil(math.log(40) / 2 / 0.002**2),
      "Bernstein", math.ceil(math.log(40) * 2 * (0.0099 + 0.002 / 3) / 0.002**2))
print("two arms, difference within 0.01 at 95%: Hoeffding, samples in each arm", math.ceil(math.log(40) / 0.01**2))
win, lose = 0.025, 0.015
paired = win + lose - (win - lose) ** 2
print("same queries, one wins 2.5% and loses 1.5%: variance of the difference", paired, "; within 0.01 at 95%: Hoeffding, range 2,", math.ceil(math.log(40) * 2 / 0.01**2),
      "; Bernstein, variance at most 0.04, b = 2,", math.ceil(math.log(40) * 2 * (0.04 + 2 * 0.01 / 3) / 0.01**2))

rng = np.random.default_rng(0)
means = np.concatenate([rng.random((20_000, 500)).mean(axis=1) for _ in range(10)])
print("\n200,000 averages of 500 uniforms, off by 0.05 or more:", int((abs(means - 0.5) >= 0.05).sum()),
      "; Hoeffding allows", 200_000 * 2 * math.exp(-2 * 500 * 0.05**2))


def fullest_of_two(rng, keys, shards):
    """Load of the fullest shard when each key goes to the emptier of two random ones."""
    load = [0] * shards
    for a, b in rng.integers(0, shards, (keys, 2)).tolist():
        load[a if load[a] <= load[b] else b] += 1
    return max(load)


print("\nk = 16,384: ln k", math.log(16384), "; 81,326 keys with a choice of two shards, fullest / average in 20 simulated runs:",
      sorted(round(fullest_of_two(rng, 81_326, 16_384) * 16_384 / 81_326, 2) for _ in range(20)))



def chernoff_level(keys, shards, target):
    """Load over the average at which one shard's Chernoff bound falls to target."""
    p, lo, hi = 1 / shards, 1.0, shards / 2
    for _ in range(100):
        mid = (lo + hi) / 2
        lo, hi = (lo, mid) if keys * kl(mid * p, p) > -math.log(target) else (mid, hi)
    return hi


for k in (16, 256, 16_384):
    print(f"{k} shards, Chernoff's level at 5%: a given shard {chernoff_level(81_326, k, 0.05):.3f}, the fullest {chernoff_level(81_326, k, 0.05 / k):.3f}")

cases = [("line", v) for v in (0, 0.4, 1)] + [("parabola", v) for v in (0, 20, 49.05, 50, 60, 95)] \
    + [("exponential", v) for v in (0, 0.05, 0.3, 0.75, 1, 1.5)]
if len(sys.argv) > 1:
    out = [dict(family=f, value=v, bound=average(curve(f, v))[0], mean=average(curve(f, v))[1]) for f, v in cases]
    json.dump({"exact": exact, "cases": out}, open(sys.argv[1], "w"), indent=1)
