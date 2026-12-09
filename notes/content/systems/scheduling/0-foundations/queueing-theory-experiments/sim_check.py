"""Check the M/M/1, M/D/1 and bimodal M/G/1 formulas at rho = 0.9 by simulation.

Lindley's recurrence for a single FIFO server, 2M requests per case, seeds 0-6.
usage: python3 sim_check.py > sim_check.json
"""
import json
import numpy as np

def sim(rng, rho, sv_fn, n=2_000_000):
    arr = np.cumsum(rng.exponential(1 / rho, n)).tolist()   # Poisson arrivals, mu = 1
    sv = sv_fn(rng, n).tolist()
    R, prev = np.empty(n), 0.0
    for i in range(n):
        a = arr[i]
        start = a if a > prev else prev
        prev = start + sv[i]
        R[i] = prev - a
    return float(R.mean()), float(np.percentile(R, 99))

fast = (1 - 0.05 * 10) / 0.95                    # bimodal: mean 1, cv^2 = 4.26
cases = {
    "M/M/1": lambda rng, n: rng.exponential(1.0, n),
    "M/D/1": lambda rng, n: np.full(n, 1.0),
    "M/G/1 bimodal": lambda rng, n: np.where(rng.random(n) < 0.05, 10.0, fast),
}
out = {k: [] for k in cases}
for seed in range(7):
    rng = np.random.default_rng(seed)
    for k, f in cases.items():
        out[k].append(sim(rng, 0.9, f))
summary = {k: {"mean_median": float(np.median([m for m, _ in v])),
               "p99_median": float(np.median([p for _, p in v])),
               "mean_min": min(m for m, _ in v), "mean_max": max(m for m, _ in v),
               "runs": v} for k, v in out.items()}
print(json.dumps(summary, indent=1))
