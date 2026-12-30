"""Every number on the page "Bayes' rule and evidence", worked out exactly
(fractions and full enumeration), and the figure's cases for its tests.

    python3 check.py            prints check.txt, writes odds-scale.json
"""
import itertools
import json
from fractions import Fraction as F
from pathlib import Path

import numpy as np
from scipy.optimize import minimize

HERE = Path(__file__).parent


def head(s):
    print(f"\n== {s}")


def pct(x, d=1):
    return f"{100 * float(x):.{d}f}%"


# ---------------------------------------------------------------- 1. counting
head("1,000 new failures, 84% flaky; a flaky test fails a rerun 1 time in 10")
flaky, broken, r = 840, 160, F(1, 10)
again = broken + flaky * r
print("fail again:", again, "of which broken", broken, "=", pct(broken / again))
prior, ratio = F(broken, flaky), 1 / r
print("odds before", prior, "= 1 to", float(1 / prior), " after", prior * ratio, "=", float(prior * ratio))
assert F(broken, 1) / again == prior * ratio / (1 + prior * ratio)
p_again = again / 1000
print("average belief afterwards:", pct(p_again), "x", pct(broken / again), "+", pct(1 - p_again), "x 0 =", pct(p_again * broken / again))
twice = prior * ratio**2
print("two reruns, if independent:", float(twice), pct(twice / (1 + twice)))


# ------------------------------------------------- 2. reruns on one machine
def ratios(events, s, r):
    """events: 'S' failed on the same machine, 'O' on another, 'B' another branch failed.
    Enumerates machine state and every run's result; no formula from the page is used."""
    out, before = [], (F(1), F(1))
    for k in range(1, len(events) + 1):
        seen = events[:k]
        lf = F(0)  # chance of seen, given flaky and one failure
        for bad, w in ((True, s), (False, 1 - s)):
            for run in itertools.product((True, False), repeat=k):  # did run i fail?
                w2 = w
                for e, f in zip(seen, run):
                    p = F(1) if (e == "S" and bad) else r
                    w2 *= p if f else 1 - p
                if all(run):
                    lf += w2
        lb = F(1)
        for e in seen:
            lb *= F(3, 200) if e == "B" else 1
        out.append((lb / before[0]) / (lf / before[1]))
        before = (lb, lf)
    return out


head("the machine is at fault in 1 flaky failure of 5")
s = F(1, 5)
steps = ratios("SSSO", s, r)
print("ratio of each rerun:", [f"{float(x):.3g}" for x in steps])
same = steps[0] * steps[1] * steps[2]
print("three on the same machine together:", float(same), "; cap", float(1 / s))
print("odds after them", float(prior * same), pct(prior * same / (1 + prior * same)))
end = prior * same * steps[3]
print("and one on another machine:", float(end), pct(end / (1 + end)))
first = ratios("O", s, r)[0]
print("one rerun on another machine alone:", float(first), " odds", float(prior * first))
print("four on fresh machines would be", float(prior * 10**4))
assert ratios("OSSS", s, r)[0] * ratios("OSSS", s, r)[1] * ratios("OSSS", s, r)[2] * ratios("OSSS", s, r)[3] == same * steps[3]
print("another branch failed too:", float(ratios("B", s, r)[0]))

cases = []
for ev in ("", "S", "SS", "SSS", "SSSO", "O", "SO", "B", "SSSOB", "SB"):
    for sh in (F(0), F(1, 5), F(3, 5)):
        for rr in (F(1, 20), F(1, 10), F(1, 2)):
            for fl in (F(84, 100), F(1, 2)):
                st = ratios(ev, sh, rr)
                o = (1 - fl) / fl
                for x in st:
                    o *= x
                cases.append(dict(events=ev, shared=float(sh), again=float(rr), flaky=float(fl), steps=[float(x) for x in st], odds=float(o)))
(HERE / "odds-scale.json").write_text(json.dumps(cases))

# --------------------------------------------- 3. 107 flaky tests, Lam et al.
head("107 flaky tests: mean rate 2.7%, one at 50%, seven at 10% or more")
N = 107


def least(m, mean, top):
    """Smallest possible sum of rate^m. The 100 tests under 10% share what is left equally."""
    rest = N * mean - top - 6 * 0.1
    return top**m + 6 * 0.1**m + 100 * (rest / 100) ** m


for k in (1, 2, 3):
    # published figures are rounded, so take the worst case within the rounding
    cap = max(N * mean / least(k + 1, mean, top) for mean in np.linspace(0.0265, 0.0275, 41) for top in np.linspace(0.495, 0.505, 41))
    exact = N * 0.027 / least(k + 1, 0.027, 0.5)
    print(f"{k} reruns fail: naive x{0.027 ** -k:,.0f}   at most x{cap:.1f} (x{exact:.1f} without rounding), so fails again at least {pct(1 / cap)}")
    # the same minimum found by a numerical optimiser, over all 107 rates
    rng = np.random.default_rng(k)
    x0 = np.r_[0.5, np.full(6, 0.12), rng.uniform(0.005, 0.03, 100)]
    x0[7:] *= (N * 0.027 - 0.5 - 0.72) / x0[7:].sum()
    res = minimize(lambda x: (x ** (k + 1)).sum() * 1e2, x0, jac=lambda x: (k + 1) * x**k * 1e2, method="SLSQP",
                   bounds=[(0.5, 0.5)] + [(0.1, 0.5)] * 6 + [(0.00025, 0.1)] * 100,
                   constraints={"type": "eq", "fun": lambda x: x.sum() - N * 0.027, "jac": lambda x: np.ones(N)}, options={"maxiter": 500, "ftol": 1e-14})
    assert abs(res.fun / 1e2 / least(k + 1, 0.027, 0.5) - 1) < 2e-3, (res.fun / 1e2, least(k + 1, 0.027, 0.5))
print("the seven tests make at least", pct((0.495 + 0.6) / (N * 0.0275)), "of all failures")
print("chance that a failure picked at random comes from the 50% test:", pct(0.5 / (N * 0.027)))

# ------------------------------------------------------ 4. how it reached you
head("one failing log, three CI systems, each run of a flaky test fails 1 time in 10")
runs = list(itertools.product((True, False), repeat=3))


def chance(rule):
    return sum((F(1, 10) ** sum(x) * F(9, 10) ** (3 - sum(x)) for x in runs if rule(x)), F(0))


for name, rule in (("reports if any of three fails", any), ("runs once", lambda x: x[0]), ("reports if all three fail", all)):
    q = chance(rule)
    print(f"{name:32} flaky test gets reported {pct(q)}  ratio x{float(1 / q):.4g}")
red = 1 - 0.985**1000
print("1,000 healthy tests, 1.5% of runs flaky: expected", 1000 * 0.015, " no red at all:", f"{0.985 ** 1000:.2g}", " ratio of 'the build is red':", 1 / red)

head("three doors: you pick 1, door 3 opens on a goat")
for host in ("knows", "stumbles"):
    w = {1: F(0), 2: F(0)}
    for car in (1, 2, 3):
        options = [d for d in (2, 3) if d != car] if host == "knows" else [2, 3]
        for d in options:
            if d == 3 and car != 3:
                w[car] += F(1, 3) / len(options)
    print(f"{host}: car behind 2 against 1 =", w[2] / w[1], " switching wins", w[2] / (w[1] + w[2]))

# ------------------------------------------------------------- 5. the archive
head("1,000 incidents: 200 long, 100 hit a key customer, independent; written up if either")
long, key = F(1, 5), F(1, 10)
cell = {(a, b): 1000 * (long if a else 1 - long) * (key if b else 1 - key) for a in (0, 1) for b in (0, 1)}
pm = {k: v for k, v in cell.items() if k != (0, 0)}
print({k: int(v) for k, v in cell.items()}, "written up", int(sum(pm.values())))
print("long, of all written up", pct(F(cell[1, 0] + cell[1, 1], sum(pm.values()))))
for b in (1, 0):
    n = sum(v for k, v in pm.items() if k[1] == b)
    print(("key customer" if b else "no key customer"), int(n), "long", int(pm[1, b]), pct(pm[1, b] / n))
# written up with these chances instead of always: the sign stays
for both, one, none in ((0.9, 0.6, 0.1), (0.9, 0.3, 0.1)):
    soft = {(1, 1): both, (1, 0): one, (0, 1): one, (0, 0): none}
    w = {k: float(v) * soft[k] for k, v in cell.items()}
    print(f"written up {both:.0%} / {one:.0%} / {none:.0%}: long given key customer", pct(w[1, 1] / (w[1, 1] + w[0, 1])), " given not", pct(w[1, 0] / (w[1, 0] + w[0, 0])))

# ---------------------------------------------------------------- 6. Simpson
head("kidney stones, Charig et al. 1986")
T = {"open": {"small": (81, 87), "large": (192, 263)}, "keyhole": {"small": (234, 270), "large": (55, 80)}}
small_all = sum(T[t]["small"][1] for t in T)
for t, g in T.items():
    a, n = map(sum, zip(*g.values()))
    x = F(g["small"][1], n)
    rs, rl = F(*g["small"]), F(*g["large"])
    assert F(a, n) == x * rs + (1 - x) * rl
    mix = F(small_all, 700)
    print(f"{t:8} small {pct(rs)}  large {pct(rl)}  all {a}/{n} {pct(F(a, n))}  share small {pct(x)}  at the shared mix {pct(mix * rs + (1 - mix) * rl)}")
print("shared mix: small", small_all, "of 700", pct(F(small_all, 700)))
o = {t: F(T[t]["large"][1], T[t]["small"][1]) for t in T}
print("odds of a larger stone: open", float(o["open"]), " keyhole", float(o["keyhole"]), " ratio", float(o["open"] / o["keyhole"]))
