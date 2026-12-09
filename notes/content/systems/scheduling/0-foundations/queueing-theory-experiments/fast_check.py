"""Mean and p99 response time of one fast server (M/G/1 with service time S/c)
for the 2%-at-25x bimodal service, by Lindley's recurrence: five runs of four
million tasks per load, for comparison with the shared-queue values in
pool_reference.json.

usage: python3 fast_check.py > fast_check.json   (about 2 CPU minutes)
"""
import json
import numpy as np

def sim_fast(c, rho, p, long, n, seed):
    rng = np.random.default_rng(seed)
    arr = np.cumsum(rng.exponential(1 / (c * rho), n)).tolist()
    short = (1 - p * long) / (1 - p)
    size = (np.where(rng.random(n) < p, long, short) / c).tolist()
    R = np.empty(n); free = 0.0
    for i in range(n):
        a = arr[i]
        free = (a if a > free else free) + size[i]
        R[i] = free - a
    R = R[n // 10:]
    return float(R.mean()), float(np.percentile(R, 99))

out = {}
for rho in (0.5, 0.9):
    runs = [sim_fast(4, rho, 0.02, 25.0, 4_000_000, s) for s in range(5)]
    out[f"bi2/4/{rho}"] = {"mean": float(np.mean([r[0] for r in runs])),
                           "p99": float(np.mean([r[1] for r in runs])), "runs": runs}
print(json.dumps(out, indent=1))
