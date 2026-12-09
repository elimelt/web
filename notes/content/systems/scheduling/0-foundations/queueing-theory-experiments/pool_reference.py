"""Independent reference values for the pool-compare figure's tests.

- Erlang C from its defining sum, and the M/M/c response-time tail by numerical
  convolution of the service density with the waiting-time distribution
  (scipy.integrate.quad), instead of the closed form the figure uses.
- M/G/c shared-queue FCFS simulation with a heap of server free times, for the
  two bimodal service distributions, where no closed form exists.

usage: python3 pool_reference.py > pool_reference.json   (about 5 CPU minutes)
"""
import heapq, json, math
import numpy as np
from scipy import integrate, optimize

def erlang_c(c, a):
    s = sum(a**k / math.factorial(k) for k in range(c))
    top = a**c / math.factorial(c) * c / (c - a)
    return top / (s + top)

def mmc_tail(c, rho, t):
    C = erlang_c(c, c * rho); th = c * (1 - rho)
    pw = lambda x: C * math.exp(-th * x)          # P(W > x)
    conv, _ = integrate.quad(lambda s: math.exp(-s) * pw(t - s), 0, t, epsabs=1e-13, epsrel=1e-11)
    return math.exp(-t) + conv

def mmc_quantile(c, rho, q):
    hi = 1.0
    while mmc_tail(c, rho, hi) > 1 - q: hi *= 2
    return optimize.brentq(lambda t: mmc_tail(c, rho, t) - (1 - q), 0, hi, xtol=1e-12, rtol=1e-12)

def sim_shared(c, rho, p, long, n, seed):
    rng = np.random.default_rng(seed)
    arr = np.cumsum(rng.exponential(1 / (c * rho), n)).tolist()
    short = (1 - p * long) / (1 - p)
    size = np.where(rng.random(n) < p, long, short).tolist()
    free = [0.0] * c; R = np.empty(n); waited = 0; w = n // 10
    for i in range(n):
        f = heapq.heappop(free); a = arr[i]
        if f > a and i >= w: waited += 1
        d = (a if a > f else f) + size[i]; heapq.heappush(free, d); R[i] = d - a
    R = R[w:]
    return float(R.mean()), float(np.percentile(R, 99)), waited / len(R)

def main():
    out = {"erlang_c": {}, "mmc_mean": {}, "mmc_p99": {}, "mmc_p50": {}, "mgc_sim": {}}
    for c in (1, 2, 4, 8, 16):
        for rho in (0.1, 0.5, 0.7, 0.9, 0.95):
            k = f"{c}/{rho}"
            C = erlang_c(c, c * rho)
            out["erlang_c"][k] = C
            out["mmc_mean"][k] = 1 + C / (c * (1 - rho))
            out["mmc_p99"][k] = mmc_quantile(c, rho, 0.99)
            out["mmc_p50"][k] = mmc_quantile(c, rho, 0.5)
    for key, p, long in (("bi5", 0.05, 10.0), ("bi2", 0.02, 25.0)):
        for c in (4, 16):
            for rho in (0.5, 0.9):
                runs = [sim_shared(c, rho, p, long, 4_000_000, s) for s in range(5)]
                out["mgc_sim"][f"{key}/{c}/{rho}"] = {
                    "mean": float(np.mean([r[0] for r in runs])), "p99": float(np.mean([r[1] for r in runs])),
                    "waited": float(np.mean([r[2] for r in runs])), "runs": runs}
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
