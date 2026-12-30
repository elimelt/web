"""Checks every entry of ../distributions.mdx. `python3 checks.py > checks.txt`, about a minute.

The formulas for the chances, the means and the variances are read as LaTeX from the page and must be the
ones typed here; beside each stands the same thing in Python, and those are compared with sums and integrals.
The lines under Draw and Library are run as they stand on the page."""
import random
import re
import sys
from collections import Counter
from functools import reduce
from itertools import product
from math import comb, factorial
from pathlib import Path

import numpy as np
import scipy
from mpmath import mp, mpf, inf, quad, nsum, exp, log, sqrt, pi, gamma as G, binomial as B, hyp1f1
from scipy import stats

import draw

mp.dps = 20
PAGE = (Path(__file__).parent.parent / "distributions.mdx").read_text()
SEED, DRAWS = 312, 100_000
low = []


def say(*a):
    print(*a, flush=True)


def entry(name):
    block = re.search(rf"^### {re.escape(name)}\n(.*?)^</Law>", PAGE, re.S | re.M).group(1)
    return dict(re.findall(r"^- \*\*(\w+)\*\* (.*)$", block, re.M))


def close(a, b, tol=1e-9):
    assert abs(a - b) <= tol * max(1, abs(b)), (a, b)


D = r"\displaystyle"
# name: kind, parameters to try (the first is used for draws), chance, mean, variance, each as (LaTeX, Python), MGF, its t
# The range is (first, last) as a function of the parameters.
S = {}
S["Bernoulli"] = dict(
    kind="steps", at=[dict(p=.3), dict(p=.85)], span=lambda p: (0, 1),
    f=(r"\Pr[X=1] = p$, $\;\Pr[X=0] = 1-p", lambda k, p: p if k == 1 else 1 - p),
    mean=("p", lambda p: p), var=("p(1-p)", lambda p: p * (1 - p)),
    mgf=("1-p+pe^t", lambda t, p: 1 - p + p * exp(t)), ts=[-2, .7])
S["Binomial"] = dict(
    kind="steps", at=[dict(n=12, p=.3), dict(n=7, p=.85)], span=lambda n, p: (0, n),
    f=(D + r"\binom{n}{k}p^k(1-p)^{n-k}", lambda k, n, p: comb(n, k) * p**k * (1 - p)**(n - k)),
    mean=("np", lambda n, p: n * p), var=("np(1-p)", lambda n, p: n * p * (1 - p)),
    mgf=("(1-p+pe^t)^n", lambda t, n, p: (1 - p + p * exp(t))**n), ts=[-2, .7])
S["Hypergeometric"] = dict(
    kind="steps", at=[dict(N=30, K=12, n=10), dict(N=20, K=15, n=9)],
    span=lambda N, K, n: (max(0, n - N + K), min(n, K)),
    f=(D + r"\binom{K}{k}\binom{N-K}{n-k}\Big/\binom{N}{n}",
       lambda k, N, K, n: mpf(comb(K, k) * comb(N - K, n - k)) / comb(N, n)),
    mean=(r"np$, with $p = K/N", lambda N, K, n: n * mpf(K) / N),
    var=(r"np(1-p)\frac{N-n}{N-1}", lambda N, K, n: n * mpf(K) / N * (1 - mpf(K) / N) * (N - n) / (N - 1)))
S["Uniform on whole numbers"] = dict(
    kind="steps", at=[dict(a=3, b=9), dict(a=-2, b=5)], span=lambda a, b: (a, b),
    f=(r"1/m$ each, with $m = b-a+1", lambda k, a, b: mpf(1) / (b - a + 1)),
    mean=("(a+b)/2", lambda a, b: mpf(a + b) / 2), var=("(m^2-1)/12", lambda a, b: mpf((b - a + 1)**2 - 1) / 12),
    mgf=(r"\frac{e^{ta}-e^{t(b+1)}}{(b-a+1)(1-e^t)}", lambda t, a, b: (exp(t * a) - exp(t * (b + 1))) / ((b - a + 1) * (1 - exp(t)))), ts=[-2, .7])
S["Geometric"] = dict(
    kind="steps", at=[dict(p=.25), dict(p=.6)], span=lambda p: (1, inf),
    f=("(1-p)^{k-1}p", lambda k, p: (1 - p)**(k - 1) * p),
    mean=("1/p", lambda p: 1 / p), var=("(1-p)/p^2", lambda p: (1 - p) / p**2),
    tail=(r"\Pr[N > k] = (1-p)^k", lambda k, p: (1 - p)**k),
    mgf=(r"\frac{pe^t}{1-(1-p)e^t}", lambda t, p: p * exp(t) / (1 - (1 - p) * exp(t))), ts=[-2, .2])
S["Negative binomial"] = dict(
    kind="steps", at=[dict(r=3, p=.4), dict(r=5, p=.7)], span=lambda r, p: (r, inf),
    f=(D + r"\binom{k-1}{r-1}p^r(1-p)^{k-r}", lambda k, r, p: B(k - 1, r - 1) * mpf(p)**r * (1 - p)**(k - r)),
    mean=("r/p", lambda r, p: r / p), var=("r(1-p)/p^2", lambda r, p: r * (1 - p) / p**2),
    mgf=(r"\big(\frac{pe^t}{1-(1-p)e^t}\big)^r", lambda t, r, p: (p * exp(t) / (1 - (1 - p) * exp(t)))**r), ts=[-2, .3])
S["Exponential"] = dict(
    kind="smooth", at=[dict(lam=2.5), dict(lam=.4)], span=lambda lam: (0, inf),
    f=(r"\lambda e^{-\lambda t}", lambda x, lam: lam * exp(-lam * x)),
    mean=(r"1/\lambda", lambda lam: 1 / lam), var=(r"1/\lambda^2", lambda lam: 1 / lam**2),
    tail=(r"\Pr[T > t] = e^{-\lambda t}", lambda x, lam: exp(-lam * x)),
    mgf=(r"\frac{\lambda}{\lambda-t}", lambda t, lam: lam / (lam - t)), ts=[-2, .3])
S["Gamma"] = dict(
    kind="smooth", at=[dict(k=3, lam=2.5), dict(k=2.5, lam=.4)], span=lambda k, lam: (0, inf),
    f=(D + r"\frac{\lambda^k t^{k-1}}{\Gamma(k)}\,e^{-\lambda t}",
       lambda x, k, lam: mpf(lam)**k * x**(k - 1) / G(k) * exp(-lam * x)),
    mean=(r"k/\lambda", lambda k, lam: k / lam), var=(r"k/\lambda^2", lambda k, lam: k / lam**2),
    mgf=(r"\big(\frac{\lambda}{\lambda-t}\big)^k", lambda t, k, lam: (lam / (lam - t))**k), ts=[-2, .3])
S["Poisson"] = dict(
    kind="steps", at=[dict(mu=3.7), dict(mu=.6)], span=lambda mu: (0, inf),
    f=(D + r" e^{-\mu}\,\frac{\mu^k}{k!}", lambda k, mu: exp(-mu) * mpf(mu)**k / G(k + 1)),
    mean=(r"\mu", lambda mu: mu), var=(r"\mu", lambda mu: mu),
    mgf=(r"e^{\mu(e^t-1)}", lambda t, mu: exp(mu * (exp(t) - 1))), ts=[-2, .7])
S["Uniform on a range"] = dict(
    kind="smooth", at=[dict(a=2, b=5), dict(a=-1, b=.5)], span=lambda a, b: (a, b),
    f=("1/(b-a)", lambda x, a, b: mpf(1) / (b - a)),
    mean=("(a+b)/2", lambda a, b: mpf(a + b) / 2), var=("(b-a)^2/12", lambda a, b: mpf(b - a)**2 / 12),
    mgf=(r"\frac{e^{tb}-e^{ta}}{t(b-a)}", lambda t, a, b: (exp(t * b) - exp(t * a)) / (t * (b - a))), ts=[-2, .7])
S["Normal"] = dict(
    kind="smooth", at=[dict(mu=1.5, sigma=2), dict(mu=-1, sigma=.7)], span=lambda mu, sigma: (-inf, mu, inf),
    f=(D + r"\frac{1}{\sigma\sqrt{2\pi}}\,e^{-(x-\mu)^2/2\sigma^2}",
       lambda x, mu, sigma: exp(-(x - mu)**2 / (2 * mpf(sigma)**2)) / (sigma * sqrt(2 * pi))),
    mean=(r"\mu", lambda mu, sigma: mu), var=(r"\sigma^2", lambda mu, sigma: sigma**2),
    mgf=(r"e^{\mu t+\sigma^2t^2/2}", lambda t, mu, sigma: exp(mu * t + mpf(sigma)**2 * t**2 / 2)), ts=[-2, .7])
S["Laplace"] = dict(
    kind="smooth", at=[dict(mu=1.5, b=2), dict(mu=-1, b=.7)], span=lambda mu, b: (-inf, mu, inf),
    f=(D + r"\frac{1}{2b}\,e^{-|x-\mu|/b}", lambda x, mu, b: exp(-abs(x - mu) / b) / (2 * b)),
    mean=(r"\mu", lambda mu, b: mu), var=("2b^2", lambda mu, b: 2 * b**2),
    mgf=(r"\frac{e^{\mu t}}{1-b^2t^2}", lambda t, mu, b: exp(mu * t) / (1 - mpf(b)**2 * mpf(t)**2)), ts=[-.4, .3])
S["Chi-square"] = dict(
    kind="smooth", at=[dict(v=4), dict(v=7)], span=lambda v: (0, inf),
    f=(D + r"\frac{x^{v/2-1}e^{-x/2}}{2^{v/2}\,\Gamma(v/2)}",
       lambda x, v: x**(mpf(v) / 2 - 1) * exp(-x / 2) / (2**(mpf(v) / 2) * G(mpf(v) / 2))),
    mean=("v", lambda v: v), var=("2v", lambda v: 2 * v),
    mgf=("(1-2t)^{-v/2}", lambda t, v: (1 - 2 * mpf(t))**(-mpf(v) / 2)), ts=[-2, .3])
S["Student t"] = dict(
    kind="smooth", at=[dict(v=5), dict(v=3)], span=lambda v: (-inf, 0, inf),
    f=(D + r"\frac{\Gamma(\frac{v+1}{2})}{\sqrt{\pi v}\;\Gamma(\frac{v}{2})}\Big(1+\frac{x^2}{v}\Big)^{-\frac{v+1}{2}}",
       lambda x, v: G(mpf(v + 1) / 2) / sqrt(pi * v) / G(mpf(v) / 2) * (1 + x**2 / mpf(v))**(-mpf(v + 1) / 2)),
    mean=(None, lambda v: 0), var=(r"\frac{v}{v-2}", lambda v: mpf(v) / (v - 2)))
S["Beta"] = dict(
    kind="smooth", at=[dict(a=3, b=6), dict(a=2.5, b=1.5)], span=lambda a, b: (0, 1),
    f=(D + r"\frac{\Gamma(a+b)}{\Gamma(a)\,\Gamma(b)}\,x^{a-1}(1-x)^{b-1}",
       lambda x, a, b: G(a + b) / G(a) / G(b) * x**(a - 1) * (1 - x)**(b - 1)),
    mean=(r"\frac{a}{a+b}", lambda a, b: mpf(a) / (a + b)),
    var=(r"\frac{ab}{(a+b)^2(a+b+1)}", lambda a, b: mpf(a) * b / (a + b)**2 / (a + b + 1)))
S["Lognormal"] = dict(
    kind="smooth", at=[dict(mu=.5, sigma=.8), dict(mu=-1, sigma=.4)], span=lambda mu, sigma: (0, exp(mu), 40, inf),
    f=(D + r"\frac{1}{x\sigma\sqrt{2\pi}}\,e^{-(\ln x-\mu)^2/2\sigma^2}",
       lambda x, mu, sigma: exp(-(log(x) - mu)**2 / (2 * mpf(sigma)**2)) / (x * sigma * sqrt(2 * pi))),
    logs=True,
    mean=(r"e^{\mu+\sigma^2/2}", lambda mu, sigma: exp(mu + mpf(sigma)**2 / 2)),
    var=(r"(e^{\sigma^2}-1)\,e^{2\mu+\sigma^2}",
         lambda mu, sigma: (exp(mpf(sigma)**2) - 1) * exp(2 * mu + mpf(sigma)**2)))
S["Pareto"] = dict(
    kind="smooth", at=[dict(m=2, alpha=4.5), dict(m=.5, alpha=3)], span=lambda m, alpha: (m, inf),
    f=(r"\alpha m^\alpha/x^{\alpha+1}", lambda x, m, alpha: alpha * mpf(m)**alpha / x**(alpha + 1)), logs=True,
    mean=(r"\frac{\alpha m}{\alpha-1}", lambda m, alpha: mpf(alpha) * m / (alpha - 1)),
    var=(r"\frac{\alpha m^2}{(\alpha-1)^2(\alpha-2)}",
         lambda m, alpha: mpf(alpha) * m**2 / (alpha - 1)**2 / (alpha - 2)),
    tail=(r"\Pr[X > x] = (m/x)^\alpha", lambda x, m, alpha: (mpf(m) / x)**alpha))
S["Cauchy"] = dict(
    kind="smooth", at=[dict(x0=1.5, s=2)], span=lambda x0, s: (-inf, x0, inf), none=True,
    f=(D + r"\frac{1}{\pi s\,\big(1+(\frac{x-x_0}{s})^2\big)}",
       lambda x, x0, s: 1 / (pi * s * (1 + ((x - x0) / mpf(s))**2))))


def total(d, g, at):
    """The average of g(x) over the formula for the chances."""
    f, span = d["f"][1], d["span"](**at)
    if d["kind"] == "steps":
        lo, hi = span
        if hi == inf:  # past 400 the terms are far below the precision for every parameter used here
            hi = 400
        return sum(g(k) * f(k, **at) for k in range(int(lo), int(hi) + 1))
    if d.get("logs"):  # x = e^y
        ends = [log(x) if 0 < x < inf else (-60 if x == 0 else 60) for x in span]
        return quad(lambda y: g(exp(y)) * f(exp(y), **at) * exp(y), [ends[0], *range(int(ends[0]) + 1, 60, 4), 60])
    return quad(lambda x: g(x) * f(x, **at), span)


table = dict(re.findall(r"^\| ([\w ,$-]+?) \| \$(.*?)\$ \|", PAGE, re.M))
table["Uniform on a range"] = table.pop("Uniform, $a$ to $b$")
table["Uniform on whole numbers"] = table.pop("Uniform, whole, $a$ to $b$")
SMALL = 1e-9

say(f"Python {sys.version.split()[0]}, NumPy {np.__version__}, SciPy {scipy.__version__}, seed {SEED}\n")
say("1. Total chance 1, mean, variance, tail and MGF, against sums and integrals of the formula on the page")
for name, d in S.items():
    rows = entry(name)
    chance = rows.get("Chance") or rows["Density"]
    assert "$" + d["f"][0] + "$" in chance, (name, chance)
    done = ["total"]
    for at in d["at"]:
        close(total(d, lambda x: 1, at), 1, SMALL)
        if d.get("none"):
            assert rows["Mean"] == rows["Variance"] == "none"
            continue
        m, v = d["mean"][1](**at), d["var"][1](**at)
        close(total(d, lambda x: x, at), m, SMALL)
        close(total(d, lambda x: (x - m)**2, at), v, SMALL)
        if d["mean"][0]:
            assert rows["Mean"].startswith("$" + d["mean"][0] + "$"), (name, rows["Mean"])
        assert rows["Variance"].startswith("$" + d["var"][0] + "$"), (name, rows["Variance"])
        if "tail" in d:
            assert "$" + d["tail"][0] + "$" == rows["Tail"], name
            for x in (3, 6):
                if d["kind"] == "steps":
                    beyond = total(d, lambda y: 1 if y > x else 0, at)
                else:
                    beyond = quad(lambda y: d["f"][1](y, **at), [x, inf])
                close(beyond, d["tail"][1](x, **at), SMALL)
        if "mgf" in d:
            assert table[name] == d["mgf"][0], (name, table[name])
            for t in d["ts"]:
                close(total(d, lambda x: exp(t * x), at), d["mgf"][1](t, **at), SMALL)
    if not d.get("none"):
        done += ["mean", "variance"] + [k for k in ("tail", "mgf") if k in d]
    say(f"   {name}: {', '.join(done)} at {len(d['at'])} settings")
assert set(table) - {"Distribution", "Multinomial"} == {k for k, d in S.items() if "mgf" in d}

# Multinomial: every outcome of 5 picks from 3 kinds.
n, p = 5, (.5, .3, .2)
w = {c: mpf(factorial(n)) / np.prod([factorial(x) for x in c]).item() * reduce(lambda a, b: a * b, (mpf(q)**x for q, x in zip(p, c)))
     for c in product(range(n + 1), repeat=3) if sum(c) == n}
close(sum(w.values()), 1)
for i in range(3):
    m = sum(c[i] * q for c, q in w.items())
    close(m, n * p[i]); close(sum((c[i] - m)**2 * q for c, q in w.items()), n * p[i] * (1 - p[i]))
    for j in range(i):
        close(sum((c[i] - n * p[i]) * (c[j] - n * p[j]) * q for c, q in w.items()), -n * p[i] * p[j])
t = (.4, -1, .2)
close(sum(exp(sum(a * b for a, b in zip(t, c))) * q for c, q in w.items()), sum(q * exp(a) for q, a in zip(p, t))**n)
rows = entry("Categorical and multinomial")
assert "$np_i$" in rows["Mean"] and "$np_i(1-p_i)$" == rows["Variance"] and "-np_ip_j" in rows["Know"]
say("   Multinomial: total, means, variances, covariances, mgf over all outcomes of 5 picks from 3 kinds\n")


# ---- Draws
def exact(name, at):
    """The chance of every whole number, from the formula on the page, not from SciPy."""
    d = S[name]
    lo, hi = d["span"](**at)
    return {k: float(d["f"][1](k, **at)) for k in range(int(lo), int(hi if hi != inf else 200) + 1)}


def fit(got, name, at, label):
    """p-value of a test that `got` follows the formula on the page."""
    d = S[name]
    got = np.asarray(got, float)
    if d["kind"] == "steps":
        want = exact(name, at)
        seen = Counter(got.astype(int))
        assert set(seen) <= set(want), (name, label)
        cells, a, b = [], 0, 0
        for k, q in want.items():
            a, b = a + seen[k], b + q * len(got)
            if b >= 20:
                cells.append([a, b]); a = b = 0
        cells[-1][0] += a; cells[-1][1] += b
        o, e = np.array(cells).T
        pv = stats.chisquare(o, e * o.sum() / e.sum()).pvalue
    else:
        # Cut into 40 cells at quantiles of the first half of the draws, and compare counts of the
        # second half with integrals.
        half = len(got) // 2
        cuts = np.quantile(got[:half], np.arange(1, 40) / 40)
        ends = [d["span"](**at)[0], *map(mpf, cuts), d["span"](**at)[-1]]
        q = [float(quad(lambda x: d["f"][1](x, **at), [a, b])) for a, b in zip(ends, ends[1:])]
        if d.get("logs"):
            q[-1] = 1 - sum(q[:-1])
        assert abs(sum(q) - 1) < 1e-6, (name, sum(q))
        o = np.histogram(got[half:], [-np.inf, *cuts, np.inf])[0]
        pv = stats.chisquare(o, np.array(q) / sum(q) * o.sum()).pvalue
    low.append((pv, name, label))
    return pv


def code(row):
    return re.findall(r"`([^`]+)`", row)


say(f"2. Draw and Library lines of the page, {DRAWS:,} draws each, p-value of a chi-square test against the formula")
random.seed(SEED)
rng = np.random.default_rng(SEED)


class Many:
    """rng, but every method returns DRAWS numbers."""
    def __getattr__(self, method):
        return lambda *a, **k: getattr(rng, method)(*a, size=DRAWS, **k)


for name, d in S.items():
    rows, at = entry(name), d["at"][0]
    line = compile(code(rows["Draw"])[0], name, "eval")
    env = {**vars(draw), **at}
    a = fit([eval(line, env) for _ in range(DRAWS)], name, at, "Draw")
    lib = code(rows["Library"])
    assert len(lib) == 2, lib
    env = {"rng": Many(), "stats": stats, "exp": np.exp, **at}
    b = fit(eval(lib[0], env), name, at, lib[0])
    frozen = eval(lib[1], env)
    for x in ([3, 4, 5] if d["kind"] == "steps" and name != "Bernoulli" else [0, 1] if name == "Bernoulli" else [.31, .7, 2.2, 4.4]):
        lo, hi = d["span"](**at)[0], d["span"](**at)[-1]
        want = float(d["f"][1](x, **at)) if lo <= x <= hi else 0
        have = frozen.pmf(x) if d["kind"] == "steps" else frozen.pdf(x)
        close(have, want, 1e-9)
    say(f"   {name}: Draw {a:.3f}, {lib[0]} {b:.3f}, {lib[1]} exact")

rows, k, n, p = entry("Categorical and multinomial"), 4, 9, [.5, .3, .15, .05]
line = compile(code(rows["Draw"])[0], "race", "eval")
seen = Counter(eval(line, {**vars(draw), "k": k, "p": [10 * x for x in p]}) for _ in range(DRAWS))
a = stats.chisquare([seen[i] for i in range(k)], [DRAWS * x for x in p]).pvalue
pick, many, frozen = code(rows["Library"])
b = stats.chisquare(np.bincount(eval(pick, {"rng": Many(), "k": k, "p": p})), [DRAWS * x for x in p]).pvalue
got = eval(many, {"rng": Many(), "n": n, "p": p})
c = [stats.chisquare(np.bincount(np.minimum(got[:, i], 3), minlength=4),
                     DRAWS * np.array([*stats.binom(n, p[i]).pmf([0, 1, 2]), stats.binom(n, p[i]).sf(2)])).pvalue for i in range(k)]
low += [(a, "Categorical", "Draw"), (b, "Categorical", pick), *((x, "Multinomial", many) for x in c)]
close(eval(frozen, {"stats": stats, "n": n, "p": p}).pmf([4, 3, 1, 1]),
      factorial(9) / (factorial(4) * factorial(3)) * .5**4 * .3**3 * .15 * .05)
say(f"   Categorical and multinomial: Draw with weights that add up to 10 {a:.3f}, {pick} {b:.3f}, {many} by kind "
    + " ".join(f"{x:.3f}" for x in c) + "\n")

# ---- What the libraries do with their arguments
say("3. Conventions")


def refuses(f):
    try:
        f()
    except ValueError as e:
        return str(e).split(".")[0]
    raise AssertionError("accepted")


r = np.random.default_rng(SEED)
say("   rng.multinomial(10, [.1, .1]) ->", r.multinomial(10, [.1, .1]), "| [.7, .6, .1] ->", refuses(lambda: r.multinomial(10, [.7, .6, .1])))
say("   rng.multinomial(10, [.7, .6]) ->", r.multinomial(10, [.7, .6]), "| [5, 3, 2] and [.1, 5] ->",
    refuses(lambda: r.multinomial(10, [5, 3, 2])), "|", refuses(lambda: r.multinomial(10, [.1, 5])))
say("   rng.choice(2, p=[.1, .1]) ->", refuses(lambda: r.choice(2, p=[.1, .1])), "| [.7, .6] ->", refuses(lambda: r.choice(2, p=[.7, .6])))
say("   stats.multinomial(10, [.1, .1]).mean() ->", stats.multinomial(10, [.1, .1]).mean())
ints = r.integers(3, 6, DRAWS), stats.randint(3, 6).support(), {random.randint(3, 6) for _ in range(1000)}
say(f"   3, 6: rng.integers up to {ints[0].max()}, stats.randint up to {ints[1][1]}, random.randint up to {max(ints[2])}")
say(f"   geometric, p = .25: rng from {r.geometric(.25, DRAWS).min()}, stats from {stats.geom(.25).support()[0]}; negative binomial, r = 3: "
    f"rng from {r.negative_binomial(3, .4, DRAWS).min()}, stats from {stats.nbinom(3, .4).support()[0]}")
say(f"   exponential: rng.exponential(5) mean {r.exponential(5, DRAWS).mean():.2f}, random.expovariate(5) mean "
    f"{np.mean([random.expovariate(5) for _ in range(DRAWS)]):.3f}, stats.expon(5) starts at {stats.expon(5).support()[0]} with mean {stats.expon(5).mean()}")
say(f"   stats.gamma(3, 2) starts at {stats.gamma(3, 2).support()[0]}; stats.uniform(2, 5) runs over {tuple(map(float, stats.uniform(2, 5).support()))}")
say(f"   rng.normal(0, 4) standard deviation {r.normal(0, 4, DRAWS).std():.2f}, stats.norm(0, 4) {stats.norm(0, 4).std()}; "
    f"Laplace b = 1: {stats.laplace(0, 1).std():.4f}")
few = stats.binom(50, .03)
close(few.cdf(2), sum(comb(50, k) * .03**k * .97**(50 - k) for k in range(3))); close(few.sf(2), 1 - few.cdf(2))
assert few.cdf(few.ppf(.99)) >= .99 > few.cdf(few.ppf(.99) - 1) and len(few.rvs(1000)) == 1000
say(f"   stats.binom(50, 0.03).cdf(2) {few.cdf(2):.4f}; x.var() of 1, 2, 4 {np.var([1, 2, 4]):.3f}, with ddof=1 {np.var([1, 2, 4], ddof=1):.3f}")
got = Counter(random.choices(range(3), weights=[5, 3, 2], k=DRAWS))
say("   random.choices with weights 5, 3, 2:", [round(got[i] / DRAWS, 3) for i in range(3)])
x = r.pareto(2.5, DRAWS)
say(f"   rng.pareto(2.5) smallest {x.min():.5f}")
say(f"   hypergeometric: rng.hypergeometric(12, 18, 10) mean {r.hypergeometric(12, 18, 10, DRAWS).mean():.2f}, stats.hypergeom(30, 12, 10) mean {stats.hypergeom(30, 12, 10).mean():.2f}\n")

# ---- What the page says under Know and Mistake
say("4. Other statements")
for n, p in ((12, .3), (7, .85), (9, .25)):
    q = stats.binom(n, p).pmf(range(n + 1))
    assert q.argmax() == int((n + 1) * p)
q = stats.binom(9, .5).pmf([4, 5, 6])
close(q[0], q[1]); assert q[1] > q[2]
close(stats.binom(5, .3).pmf(range(6)) @ np.array([stats.binom(7, .3).pmf(4 - i) for i in range(6)]), stats.binom(12, .3).pmf(4))
say("   binomial: peak at floor((n+1)p); 5 tries and 7 tries add up to 12")
ps = [.1, .9, .2, .4]
say(f"   chances {ps}: variance {sum(q * (1 - q) for q in ps):.2f}, binomial with the same mean {4 * .4 * .6:.2f}")
for k in range(8):
    close(stats.hypergeom(20, 8, 7).pmf(k), stats.hypergeom(20, 7, 8).pmf(k))
say("   hypergeometric: n and K can be swapped")
m, shape = 3 * .6 / .4, 3
close(stats.nbinom(3, .4).mean(), m); close(stats.nbinom(3, .4).var(), m + m * m / 3)
for k in range(8):
    close(quad(lambda y: exp(-y) * y**k / G(k + 1) * S["Gamma"]["f"][1](y, 3, .4 / .6), [0, inf]), stats.nbinom(3, .4).pmf(k))
law = stats.nbinom(4**2 / (11 - 4), 4 / 11)
close(law.mean(), 4); close(law.var(), 11)
s2 = np.log(1 + 7 / 3**2)
law = stats.lognorm(s2**.5, scale=np.exp(np.log(3) - s2 / 2))
close(law.mean(), 3); close(law.var(), 7)
say("   parameters from mean and variance: negative binomial (4, 11), lognormal (3, 7)")
say("   failures before the 3rd success: variance mean + mean^2/r; a Poisson count with a gamma mean, shape r, rate p/(1-p)")
close(stats.expon.median(), np.log(2)); say(f"   exponential: median {np.log(2):.3f} of the mean")
for t in (.5, 2, 4):
    close(stats.gamma(3, scale=1 / 2.5).sf(t), stats.poisson(2.5 * t).cdf(2))
say("   gamma, whole k: later than t if fewer than k events by t")
xs = [mpf(1) / 4, 1, 2]
post = [S["Gamma"]["f"][1](y, 3, 2) * exp(-1.5 * y) * (1.5 * y)**4 for y in xs]
new = [S["Gamma"]["f"][1](y, 7, 3.5) for y in xs]
close(post[0] / post[1], new[0] / new[1]); close(post[2] / post[1], new[2] / new[1])
say("   gamma belief (3, rate 2) after 4 events in 1.5: gamma (7, rate 3.5)")
for i in range(5):
    for j in range(5):
        close(stats.poisson(4).pmf(i + j) * stats.binom(i + j, .3).pmf(i), stats.poisson(1.2).pmf(i) * stats.poisson(2.8).pmf(j))
say("   Poisson: kept and dropped events are independent Poisson counts")
hours = [.2, 3, .5, 2.3]  # a rate that moves in the same way under every count
total_, one = reduce(np.convolve, [stats.poisson(h).pmf(range(60)) for h in hours])[:60], stats.poisson(6).pmf(range(60))
mix = np.mean([stats.poisson(4 * h).pmf(range(60)) for h in hours], axis=0)  # a rate that differs from count to count
m = mix @ np.arange(60)
say(f"   Poisson: a rate that moves within each count leaves it Poisson (gap {abs(total_ - one).max():.0e}); one that differs from count to count: mean {m:.2f}, variance {mix @ np.arange(60)**2 - m * m:.2f}")
say("   normal within 1, 2, 3 sd:", [f"{stats.norm.cdf(z) - stats.norm.cdf(-z):.4f}" for z in (1, 2, 3)])
grid = np.linspace(-9, 9, 2001)
assert (stats.laplace.pdf(grid) <= stats.laplace.pdf(grid - .7) * np.exp(.7) * (1 + 1e-12)).all()
say("   Laplace: moved by 0.7 b, densities within a factor e^0.7")
data = np.random.default_rng(1).normal(size=9)
best = min(np.linspace(-3, 3, 60001), key=lambda mu: abs(data - mu).sum())
assert abs(best - np.median(data)) < 1e-4
say("   Laplace: likelihood largest at the median")
x = r.normal(5, 3, (DRAWS, 5))
s2 = x.var(axis=1, ddof=1)
a = stats.kstest(4 * s2 / 9, stats.chi2(4).cdf).pvalue
b = stats.kstest((x.mean(axis=1) - 5) / np.sqrt(s2 / 5), stats.t(4).cdf).pvalue
low += [(a, "variance of 5 values", "chi-square"), (b, "mean of 5 values", "t")]
say(f"   5 normal values: (n-1)s^2/sigma^2 is chi-square with 4 ({a:.3f}), the scaled mean is t with 4 ({b:.3f})")
say(f"   t with 4: within 1.96 {2 * stats.t(4).cdf(1.96) - 1:.4f}, 97.5% point {stats.t(4).ppf(.975):.3f}; "
    f"farthest from normal at v = 5, 50, 500: " + ", ".join(f"{np.abs(stats.t(v).cdf(grid) - stats.norm.cdf(grid)).max():.4f}" for v in (5, 50, 500)))
post = [S["Beta"]["f"][1](y, 1, 1) * y**2 * (1 - y)**5 for y in (.2, .5, .9)]
new = [S["Beta"]["f"][1](y, 3, 6) for y in (.2, .5, .9)]
close(post[0] / post[1], new[0] / new[1]); close(post[2] / post[1], new[2] / new[1])
say("   beta: from uniform, 2 successes and 5 failures give a = 3, b = 6")
say(f"   lognormal: median e^mu ({stats.lognorm(.8, scale=np.exp(.5)).median() / np.exp(.5):.6f} of it), mean over median at sigma = 1 {np.exp(.5):.3f}")
close(quad(lambda y: y * S["Pareto"]["f"][1](y, 2, 2.5), [7, inf]) / S["Pareto"]["tail"][1](7, 2, 2.5), 2.5 / 1.5 * 7, 1e-8)
alpha = np.log(5) / np.log(4)
q = quad(lambda y: y * S["Pareto"]["f"][1](y, 1, alpha), [mpf(5)**(1 / mpf(alpha)), 1e3, 1e6, 1e12, 1e40, 1e80, inf]) / (alpha / (alpha - 1))
share = .2**(1 - 1 / alpha)
close(share, .8)
say(f"   Pareto: mean beyond x is alpha/(alpha-1) x; the top fifth holds {share:.3f} at alpha = {alpha:.3f}")
say(f"   Cauchy: within s of the middle {stats.cauchy.cdf(1) - stats.cauchy.cdf(-1):.3f}\n")


# ---- The map
say("5. The arrows of the map. Exact ones: largest gap between distribution functions, or p-value of 100,000 simulated.")
say("   Limits: largest gap between distribution functions at growing settings")


def pval(got, law):
    p = stats.kstest(got, law.cdf).pvalue
    low.append((p, "map", str(law.dist.name)))
    return f"p-value {p:.3f}"


def gap(sf, law, xs):
    return max(abs(sf(x) - law(x)) for x in xs)


def arrow(a, b, how, result):
    say(f"   {a} -> {b}: {how}: {result}")


U, N = r.random, r.standard_normal
steps = np.arange(0, 400)
arrow("uniform", "bernoulli", "U < p", f"chance {(U(DRAWS) < .3).mean():.3f} for p = 0.3")
arrow("uniform", "exponential", "-ln U", pval(-np.log(1 - U(DRAWS)), stats.expon()))
conv = reduce(np.convolve, [[.7, .3]] * 12)
arrow("bernoulli", "binomial", "sum of n", f"gap {abs(conv - stats.binom(12, .3).pmf(range(13))).max():.0e}")
arrow("hypergeometric", "binomial", "n << N", "gap " + ", ".join(
    f"{gap(stats.hypergeom(M, M * 3 // 10, 10).cdf, stats.binom(10, .3).cdf, range(11)):.4f}" for M in (30, 300, 3000)) + " for n = 10, N = 30, 300, 3000")
first = np.array([.7**(k - 1) * .3 for k in range(1, 40)])
arrow("bernoulli", "geometric", "tries to first 1", f"gap {abs(first - stats.geom(.3).pmf(range(1, 40))).max():.0e}")
g = stats.geom(.4).pmf(range(400))
three = reduce(np.convolve, [g] * 3)[:400]
arrow("geometric", "negative-binomial", "sum of r", f"gap {abs(three - stats.nbinom(3, .4, loc=3).pmf(range(400))).max():.0e}")
arrow("binomial", "poisson", "p -> 0, np = mu", "gap " + ", ".join(
    f"{gap(stats.binom(n, 3 / n).cdf, stats.poisson(3).cdf, range(30)):.4f}" for n in (10, 100, 1000)) + " for mu = 3, n = 10, 100, 1000")


def to_normal(law):
    ks = np.arange(max(0, int(law.mean() - 9 * law.std())), int(law.mean() + 9 * law.std()) + 2)
    f, m, s = law.cdf(ks), law.mean(), law.std()
    return max(abs(f - stats.norm.cdf((ks - m) / s)).max(), abs(f[:-1] - stats.norm.cdf((ks[1:] - m) / s)).max())


arrow("binomial", "normal", "np(1-p) large", "gap " + ", ".join(f"{to_normal(stats.binom(n, .3)):.4f}" for n in (10, 1000, 100000)) + " for p = 0.3, n = 10, 1000, 100000")
arrow("poisson", "normal", "mu large", "gap " + ", ".join(f"{to_normal(stats.poisson(m)):.4f}" for m in (3, 300, 30000)) + " for mu = 3, 300, 30000")
ts = np.linspace(.001, 20, 20001)
arrow("geometric", "exponential", "p -> 0, times p", "gap " + ", ".join(
    f"{max(abs(1 - (1 - p)**np.floor(ts / p + 1e-9) - stats.expon.cdf(ts))):.4f}" for p in (.1, .01, .001)) + " for p = 0.1, 0.01, 0.001")
arrow("negative-binomial", "gamma", "p -> 0, times p", "gap " + ", ".join(
    f"{max(abs(stats.nbinom(3, p, loc=3).cdf(np.floor(ts / p + 1e-9)) - stats.gamma(3).cdf(ts))):.4f}" for p in (.1, .01, .001)) + " for r = 3, p = 0.1, 0.01, 0.001")
arrow("exponential", "gamma", "sum of k", pval(r.exponential(1, (DRAWS, 3)).sum(axis=1), stats.gamma(3)))
arrow("exponential", "pareto", "m e^X", pval(2 * np.exp(r.exponential(1 / 4.5, DRAWS)), stats.pareto(4.5, scale=2)))
arrow("exponential", "laplace", "X - Y", pval(r.exponential(1, DRAWS) - r.exponential(1, DRAWS), stats.laplace()))
arrow("gamma", "beta", "G/(G+H)", pval((lambda a, b: a / (a + b))(r.gamma(3, 2, DRAWS), r.gamma(6, 2, DRAWS)), stats.beta(3, 6)))
arrow("gamma", "normal", "k large", "gap " + ", ".join(
    f"{max(abs(stats.gamma(k).cdf(k + k**.5 * grid) - stats.norm.cdf(grid))):.4f}" for k in (3, 300, 30000)) + " for k = 3, 300, 30000")
arrow("gamma", "chi-square", "k = v/2, rate 1/2", f"gap {gap(stats.gamma(2.5, scale=2).cdf, stats.chi2(5).cdf, ts):.0e}")
arrow("normal", "chi-square", "sum of v squares", pval((N((DRAWS, 5))**2).sum(axis=1), stats.chi2(5)))
arrow("normal", "lognormal", "e^X", pval(np.exp(.5 + .8 * N(DRAWS)), stats.lognorm(.8, scale=np.exp(.5))))
arrow("normal", "student-t", "Z / sqrt(C/v)", pval(N(DRAWS) / np.sqrt(r.chisquare(5, DRAWS) / 5), stats.t(5)))
arrow("chi-square", "student-t", "Z / sqrt(C/v)", "the same")
arrow("student-t", "cauchy", "v = 1", f"gap {gap(stats.t(1).cdf, stats.cauchy.cdf, grid):.0e}")
say("   A ratio of two normals is Cauchy: " + pval(N(DRAWS) / N(DRAWS), stats.cauchy()))

say(f"\n{len(low)} random tests. The three smallest p-values:")
for p, a, b in sorted(low)[:3]:
    say(f"   {p:.4f} {a}, {b}")
assert min(low)[0] > .05 / len(low)
