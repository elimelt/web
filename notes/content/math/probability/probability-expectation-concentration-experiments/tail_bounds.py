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
print("Bernstein, b = 0.95", math.exp(-50**2 / (2 * (var + 0.95 * 50 / 3))))
print("normal approximation", norm.sf(50 / math.sqrt(var)), "ratio", exact / norm.sf(50 / math.sqrt(var)))
print("e^(2s 20), what 120 failures count for", math.exp(2 * best * 20))

print("\nTen times the traffic, alert at 1,000 of 10,000")
print("Markov 0.5, Chebyshev", 10 * var / 500**2, "Chernoff log10", -10000 * kl(0.1, 0.05) / math.log(10))
print("One shared cause, all 1,000 fail with probability 0.05: variance", 1000**2 * 0.05 * 0.95, "Chebyshev", 1000**2 * 0.05 * 0.95 / 50**2)

print("\nSamples for a mean in [0, 1] within 0.01")
for conf, e in ((0.95, 0.01), (0.999, 0.01), (0.95, 0.005)):
    print(conf, e, "Hoeffding", math.ceil(math.log(2 / (1 - conf)) / (2 * e * e)))
print("Chebyshev", 1 / (4 * 0.05 * 0.01**2), "normal", norm.isf(0.025) ** 2 / 4 / 0.01**2)


def off(n, p, e):
    """Probability that the average of n yes/no values is off by e or more."""
    return binom.cdf(math.floor(n * (p - e) + 1e-9), n, p) + binom.sf(math.ceil(n * (p + e) - 1e-9) - 1, n, p)


bad = [n for n in range(9000, 18446) if off(n, 0.5, 0.01) > 0.05]
print("fair coin: last n that misses 95%", max(bad), "; at 18,445 off with probability", off(18445, 0.5, 0.01))
print("rate at most 1%, within 0.2 points: Hoeffding", math.ceil(math.log(40) / 2 / 0.002**2),
      "Bernstein", math.ceil(math.log(40) * 2 * (0.0099 + 0.002 / 3) / 0.002**2))

rng = np.random.default_rng(0)
means = np.concatenate([rng.random((20_000, 500)).mean(axis=1) for _ in range(10)])
print("\n200,000 averages of 500 uniforms, off by 0.05 or more:", int((abs(means - 0.5) >= 0.05).sum()),
      "; Hoeffding allows", 200_000 * 2 * math.exp(-2 * 500 * 0.05**2))

cases = [("line", v) for v in (0, 0.4, 1)] + [("parabola", v) for v in (0, 20, 49.05, 50, 60, 95)] \
    + [("exponential", v) for v in (0, 0.05, 0.3, 0.75, 1, 1.5)]
if len(sys.argv) > 1:
    out = [dict(family=f, value=v, bound=average(curve(f, v))[0], mean=average(curve(f, v))[1]) for f, v in cases]
    json.dump({"exact": exact, "cases": out}, open(sys.argv[1], "w"), indent=1)
