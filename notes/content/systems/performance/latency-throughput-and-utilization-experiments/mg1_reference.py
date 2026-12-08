"""Reference values for the M/G/1 FCFS response-time percentiles the figure draws.

Independent of the figure's solver (a forward-stepping integral equation on a
grid), this script computes the same percentiles two other ways:

- constant service: Crommelin's exact M/D/1 waiting-time distribution,
  P(W <= t) = (1 - rho) sum_{k=0}^{floor(t)} (rho (k - t))^k / k! e^{-rho (k - t)},
  evaluated with 150 significant digits because the series alternates;
- constant and bimodal service: a Lindley-recursion simulation,
  W_{n+1} = max(0, W_n + S_n - A_{n+1}), with 4 million jobs per point.

It also checks the M/M/m "knee" values quoted in the note.

Run from notes/:
    python3 -I content/systems/performance/latency-throughput-and-utilization-experiments/mg1_reference.py \
        > content/systems/performance/latency-throughput-and-utilization-experiments/mg1_reference.json
Requires mpmath and numpy. Times are in units of the mean service time.
"""

import json
import math

import mpmath as mp
import numpy as np

mp.mp.dps = 150

def md1_response_cdf(rho, t):
    """Crommelin (1932): exact M/D/1 FCFS, unit service time; R = W + 1."""
    w = t - 1
    if w < 0:
        return 0.0
    w = mp.mpf(w)
    total = mp.mpf(0)
    for k in range(int(mp.floor(w)) + 1):
        x = rho * (k - w)
        total += x**k / mp.factorial(k) * mp.e ** (-x)
    return float((1 - rho) * total)


def md1_percentile(rho, q):
    lo, hi = 1.0, 2.0
    while md1_response_cdf(rho, hi) < q:
        lo, hi = hi, hi * 2
    if md1_response_cdf(rho, 1.0) >= q:
        return 1.0
    for _ in range(50):
        mid = (lo + hi) / 2
        if md1_response_cdf(rho, mid) < q:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def lindley(dist, rho, n=4_000_000, seed=1):
    rng = np.random.default_rng(seed)
    gaps = rng.exponential(1 / rho, n)
    if dist == "const":
        svc = np.ones(n)
    else:
        svc = np.where(rng.random(n) < 0.9, 0.5, 5.5)
    w = np.empty(n)
    cur = 0.0
    a = (svc[:-1] - gaps[1:]).tolist()
    w[0] = 0.0
    for i, d in enumerate(a, 1):
        cur = cur + d
        if cur < 0:
            cur = 0.0
        w[i] = cur
    return w + svc


def percentile(dist, rho, q):
    if dist == "exp":
        return -math.log(1 - q) / (1 - rho)
    return md1_percentile(rho, q)


def erlang_c(m, a):
    """Probability of waiting in M/M/m with offered load a = lambda * S."""
    rho = a / m
    term, total = 1.0, 1.0
    for k in range(1, m):
        term *= a / k
        total += term
    last = term * a / m / (1 - rho)
    return last / (total + last)


def mmm_knee(m):
    """Utilization minimizing R/rho for M/M/m (Millsap's knee)."""
    def r_over_rho(rho):
        r = 1 + erlang_c(m, m * rho) / (m * (1 - rho))
        return r / rho
    lo, hi = 1e-6, 1 - 1e-9
    for _ in range(200):  # golden-section search; R/rho is unimodal
        a = hi - (hi - lo) * 0.618033988749895
        b = lo + (hi - lo) * 0.618033988749895
        if r_over_rho(a) < r_over_rho(b):
            hi = b
        else:
            lo = a
    return (lo + hi) / 2


def main():
    rhos = [0.3, 0.5, 0.7, 0.8, 0.9, 0.95]
    qs = [0.5, 0.9, 0.99, 0.999]
    out = {"exact": {}, "simulated": {}, "knee": {}}
    for dist in ["exp", "const"]:
        out["exact"][dist] = {
            str(rho): {str(q): percentile(dist, rho, q) for q in qs} for rho in rhos
        }
    for dist in ["const", "bimodal"]:
        out["simulated"][dist] = {}
        for rho in rhos:
            r = lindley(dist, rho, seed=int(rho * 100))
            r = r[len(r) // 10:]  # drop warm-up
            out["simulated"][dist][str(rho)] = {
                "mean": float(r.mean()),
                **{str(q): float(np.quantile(r, q)) for q in qs},
            }
    for m in [1, 2, 4, 8, 16, 32, 64, 128]:
        out["knee"][str(m)] = mmm_knee(m)
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
