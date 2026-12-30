"""Angles and lengths of random vectors: every number on the page that needs no data.

Run: python3 directions.py --json > directions.txt   (about half a minute)
With --json it writes cloud.json, against which the figure's own arithmetic is tested.
"""

import json
import math
import sys
from pathlib import Path

import numpy as np
from scipy import integrate, stats

from project import numbers_needed

HERE = Path(__file__).parent
rad, deg = math.radians, math.degrees


def beyond(d, off):
    """P(the angle of two random directions is more than off degrees from 90).
    The squared cosine has a beta distribution."""
    return stats.beta.sf(math.sin(rad(off)) ** 2, 0.5, (d - 1) / 2)


def head(title):
    print(f"\n== {title}")


head("The angle of two random directions")
for d in (2, 3, 10, 100, 768, 3072):
    # From the density sin^(d-2), by numerical integration, as a second way to get the same.
    f = lambda a: math.sin(a) ** (d - 2)
    whole = 2 * integrate.quad(f, 0, math.pi / 2, points=[math.pi / 2 - 0.2], limit=500)[0]
    tail = 2 * integrate.quad(f, 0, rad(80), points=[rad(70)], limit=500, epsabs=0)[0]
    middle = deg(math.asin(math.sqrt(stats.beta.ppf(0.95, 0.5, (d - 1) / 2))))
    p = beyond(d, 10)
    assert abs(tail / whole / p - 1) < 1e-6
    print(f"d={d:5}  sd of cosine {1 / math.sqrt(d):.5f} = {deg(math.asin(1 / math.sqrt(d))):6.3f} deg from 90;"
          f"  95% within {middle:6.3f} deg;  beyond 10 deg: {p:.4g} (1 in {1 / p:,.1f})")
print("beyond 10 deg in 3 dimensions, closed form 1 - sin 10 =", 1 - math.sin(rad(10)))

head("The bound 2 cos(off)^d against the exact chance")
for d in (3, 100, 768, 3072):
    for off in (5, 10, 15, 30):
        exact, bound = beyond(d, off), 2 * math.cos(rad(off)) ** d
        assert exact <= bound
        print(f"d={d:5} off {off:2} deg: exact {exact:.3g}, bound {bound:.3g}, ratio {bound / exact:.3g}")

head("How many random directions, all pairs within off degrees of 90 with probability at least 1/2")
print("largest n with n(n-1)/2 * chance <= 1/2; from the bound: cos^(-d/2)/sqrt(2)")
for d in (100, 768, 3072):
    row = []
    for off in (5, 10, 15, 20):
        p = beyond(d, off)
        n = 0.5 + math.sqrt(0.25 + 1 / p)
        row.append(f"{off} deg: {n:.4g} (bound gives {math.cos(rad(off)) ** (-d / 2) / math.sqrt(2):.3g})")
    print(f"d={d:5}  " + ";  ".join(row))
rng = np.random.default_rng(1)
tries, n, d, off = 400, 887, 768, 10
none = 0
for _ in range(tries):
    v = rng.standard_normal((n, d), dtype=np.float32)
    v /= np.linalg.norm(v, axis=1)[:, None]
    c = np.abs(v @ v.T)
    np.fill_diagonal(c, 0)
    none += c.max() < math.sin(rad(off))
print(f"simulated: {n} directions in {d} dimensions, {tries} times: no pair beyond {off} deg in {none / tries:.3f}"
      f" +- {math.sqrt(none / tries * (1 - none / tries) / tries):.3f}; exp(-1/2) = {math.exp(-0.5):.3f}")

head("The length of a normal vector")
for d in (1, 2, 3, 10, 100, 768, 12161):
    m, v = stats.chi.stats(d)
    miss = v + (m - math.sqrt(d)) ** 2
    assert miss <= 2
    print(f"d={d:5}  sqrt(d) {math.sqrt(d):8.3f}  mean {m:8.3f}  sd {math.sqrt(v):.4f}  mean square of (length - sqrt d) {miss:.4f}")
lo, hi = stats.chi.ppf([0.025, 0.975], 768)
print(f"768: 95% of lengths from {lo:.2f} to {hi:.2f}, which is {lo / math.sqrt(768):.3f} to {hi / math.sqrt(768):.3f} of sqrt(768)")
lo, hi = stats.chi.ppf([0.025, 0.975], 3)
print(f"3: 95% of lengths from {lo:.2f} to {hi:.2f}, which is {lo / math.sqrt(3):.3f} to {hi / math.sqrt(3):.3f} of sqrt(3)")

head("Balls and cubes")
for d in (2, 3, 20, 100, 768):
    log_share = (d / 2 * math.log(math.pi) - math.lgamma(d / 2 + 1) - d * math.log(2)) / math.log(10)
    print(f"d={d:4}  outer 1% of the radius holds {1 - 0.99**d:.5f} of the ball;  half lies outside radius {0.5 ** (1 / d):.5f};"
          f"  ball fills 10^{log_share:.3f} of its cube, or {10**log_share:.3g}")
p = rng.uniform(-1, 1, (20000, 768))
length = np.linalg.norm(p, axis=1)
print(f"cube [-1,1]^768: length of a uniform point: sqrt(d/3) = {math.sqrt(256):.1f}, sd by the rule sqrt(1/15) = {math.sqrt(1 / 15):.4f},"
      f" simulated mean {length.mean():.3f} sd {length.std():.4f}; corner {math.sqrt(768):.2f}")
u = rng.standard_normal((200000, 5))
u *= (rng.random(200000) ** (1 / 5) / np.linalg.norm(u, axis=1))[:, None]
print("point in a 5-ball as direction times U^(1/5): share with length under 0.8:", np.mean(np.linalg.norm(u, axis=1) < 0.8), "should be", 0.8**5)

head("The tail (c e^(1-c))^(k/2) of a sum of k squares, and the rate on lengths")
for k in (1, 5, 50, 1000):
    for c in (0.25, 0.81, 1.21, 2.0):
        exact = stats.chi2.sf(c * k, k) if c > 1 else stats.chi2.cdf(c * k, k)
        bound = (c * math.exp(1 - c)) ** (k / 2)
        assert exact <= bound
        print(f"k={k:4} c={c}: exact {exact:.3g}  bound {bound:.3g}")
for e in np.linspace(0.001, 0.999, 999):
    rate = e**2 - e**3 / 3
    for c in ((1 + e) ** 2, (1 - e) ** 2):
        assert (c - 1 - math.log(c)) / 2 >= rate - 1e-15
print("(c - 1 - ln c)/2 >= e^2 - e^3/3 at c = (1 +- e)^2 for 999 values of e from 0.001 to 0.999")

head("How many numbers a projection needs")
for n in (2228, 10**6, 10**9):
    print(f"n={n:,}: error 10%, risk 5%: k={numbers_needed(n, 0.1, 0.05)};  error 5%: {numbers_needed(n, 0.05, 0.05)};"
          f"  error 20%: {numbers_needed(n, 0.2, 0.05)}")
n = 2228
pairs = n * (n - 1) / 2
k = 1
both = lambda k: pairs * (stats.chi2.sf(1.21 * k, k) + stats.chi2.cdf(0.81 * k, k))
while both(k) > 0.05:
    k += 1
print(f"n={n}: with the exact chi-square tails instead of the bound, still by the union bound: k={k}")

if "--json" in sys.argv:
    ref = {str(d): {"length": [stats.chi.ppf(q, d) for q in (0.025, 0.25, 0.5, 0.975)],
                    "off95": deg(math.asin(math.sqrt(stats.beta.ppf(0.95, 0.5, (d - 1) / 2))))}
           for d in (2, 3, 9, 30, 99, 767, 3071)}
    (HERE / "cloud.json").write_text(json.dumps(ref, indent=1) + "\n")
