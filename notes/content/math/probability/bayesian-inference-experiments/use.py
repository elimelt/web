"""When drawing from the beliefs goes wrong: late answers, moving rates, and the
shares it leaves behind.

python3 use.py > use.txt      (about five minutes)
"""

from math import sqrt

import numpy as np
from scipy import stats

from pages import N, RATES, say, simulate, title

NONE = ((0, 0), (0, 0))

title("Answers that arrive in batches (4,000 runs of 10,000)")
for batch in (1, 100, 1000):
    for rule in ("draw", "ucb1", "klucb"):
        print(f"batch {batch:5}: {rule} lost", say(simulate(rule, 4000, N, batch=batch, seed=21)[0]), flush=True)
print("batch  1000, but the bonus counts every view at once, before its result is known")
for rule in ("ucb1", "klucb"):
    print(f"             {rule} lost", say(simulate(rule, 4000, N, batch=1000, seed=21, views_now=True)[0]), flush=True)

title("The rates of A and B change places after 5,000 visitors (2,000 runs)")
for forget in (None, 0.999, 0.998):
    lost, *_, at = simulate("draw", 2000, N, swap=5000, forget=forget, seed=22)
    still, *_ = simulate("draw", 2000, N, forget=forget, seed=23)
    print(f"keep {forget}: before {say(at['swap'])}  after {say(lost - at['swap'])}  and if nothing changes, all 10,000: {say(still)}", flush=True)

title("Shares seen after 10,000 visitors, starting with no record (10,000 runs)")
_, signed, shown, _ = simulate("draw", 10000, N, start=NONE, seed=24)
for v, name in enumerate("AB"):
    seen = shown[v] > 0
    print(f"{name}: rate {RATES[v]:.0%}, share seen, average over runs {say(100 * signed[v][seen] / shown[v][seen])} %, visitors: mean {shown[v].mean():.0f}, median {np.median(shown[v]):.0f}; never shown in {(~seen).sum()} runs")
m = np.median(shown[0])
off = 100 * signed[0] / shown[0] - 15
print(f"A's share misses its rate by {sqrt((off**2).mean()):.2f} points (root mean square), median {np.median(abs(off)):.2f}; a fair sample of 5,000 by {100 * sqrt(0.15 * 0.85 / 5000):.2f}, of {m:.0f} by {100 * sqrt(0.15 * 0.85 / m):.2f}")
half = lambda q: 1.96 * 100 * sqrt(0.15 * 0.85 / q)
print(f"95% half-width for A's rate: with {m:.0f} visitors ±{half(m):.1f} points, with 5,000 ±{half(5000):.1f}")
few = shown[0] < m
print(f"A's share within {half(m):.1f} points of its rate in {100 * (abs(off) < half(m)).mean():.0f}% of runs")
print(f"runs with fewer visitors to A than the median: share {100 * (signed[0] / shown[0])[few].mean():.1f}%, with more: {100 * (signed[0] / shown[0])[~few].mean():.1f}%")

title("Is the belief itself still right? Rates drawn from the uniform prior")
rng = np.random.default_rng(25)
runs, n = 40000, 1000
p = rng.random((2, runs))
s, f = np.ones((2, runs)), np.ones((2, runs))
rows = np.arange(runs)
for _ in range(n):
    d = rng.beta(s, f)
    c = (d[1] > d[0]).astype(int)
    hit = rng.random(runs) < p[c, rows]
    s[c, rows] += hit
    f[c, rows] += ~hit
lo, hi = stats.beta.ppf(0.025, s, f), stats.beta.ppf(0.975, s, f)
worse = p.argmin(0)
held = (lo <= p) & (p <= hi)
print(f"{runs:,} pairs of rates, {n:,} visitors each: 95% range holds the rate {100 * held.mean():.2f}% of the time (se 0.08), the worse version's {100 * held[worse, rows].mean():.2f}%")
mean = s / (s + f)
print(f"belief average minus rate: {100 * (mean - p).mean():.3f} points (se {100 * (mean - p).std() / sqrt(2 * runs):.3f}); share seen minus rate {100 * np.nanmean(np.where(s + f > 2, (s - 1) / np.maximum(s + f - 2, 1) - p, np.nan)):.3f} points")
