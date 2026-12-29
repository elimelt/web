"""Tests queues.py and computes the numbers the note takes from it.

- the formulas against pool_reference.json, sim_check.json and a simulation
- mean response of 1,000 jobs in a row at 90% load, 2,000 times
- what 11 us of work between requests does to the fast server of results.jsonl

usage: python3 check_queues.py > check_queues.json   (under a minute)
"""
import json
import os

import numpy as np

from queues import wait_many, wait_one, waits

here = os.path.dirname(os.path.abspath(__file__))
load = lambda name: json.load(open(os.path.join(here, name)))
close = lambda a, b, e: abs(a - b) <= e * max(1, abs(b))

ref = load("pool_reference.json")
for key, mean in ref["mmc_mean"].items():
    c, rho = key.split("/")
    c, rho = int(c), float(rho)
    assert close(1 + wait_many(c * rho, 1, c), mean, 1e-9), key

sim = load("sim_check.json")
long_jobs = {"M/M/1": 1, "M/D/1": 0, "M/G/1 bimodal": 0.05 * 100 + 0.95 * (0.5 / 0.95) ** 2 - 1}
for name, spread in long_jobs.items():
    assert close(1 + wait_one(0.9, 1, spread), sim[name]["mean_median"], 0.02), name

# E's two systems: one job a second, and ten every ten seconds.
even = [(t, 0.5) for t in range(1000)]
burst = [(t - t % 10, 0.5) for t in range(1000)]
assert sum(waits(even)) == 0
assert sum(waits(burst)) / 1000 == 2.25

rng = np.random.default_rng(1)
n = 400_000
log = zip(np.cumsum(rng.exponential(1 / 0.7, n)), rng.exponential(1, n))
long_run = sum(waits(log)) / n
assert close(long_run, wait_one(0.7, 1), 0.03), long_run

# Bursts of ten at other loads: the true wait stays 4.5 S, Kingman's form moves.
S = 0.5
bursts = {}
for rho in (0.5, 0.8):
    every = 10 * S / rho
    true = sum(waits([(k // 10 * every, S) for k in range(1000)])) / 1000
    bursts[str(rho)] = {"true": true, "kingman": rho / (1 - rho) * (9 + 0) / 2 * S}

means = []
for _ in range(2000):
    # Start from the stationary wait, so nothing here is warm-up.
    w = rng.exponential(10) if rng.random() < 0.9 else 0.0
    total = 0.0
    gaps, sizes = rng.exponential(1 / 0.9, 1000), rng.exponential(1, 1000)
    for g, s in zip(gaps.tolist(), sizes.tolist()):
        total += w + s
        w = max(0.0, w + s - g)
    means.append(total / 1000)

runs = [json.loads(line) for line in open(os.path.join(here, "results.jsonl"))]
fast = [r for r in runs if (r["mode"], r["dist"], r["rho"]) == ("fast", "exp", 0.9)]
pick = lambda k: float(np.median([r[k] for r in fast]))
sleep, extra = pick("svc_mean"), pick("turnaround_us") / 1000
held = sleep + extra
rate = 3.6  # requests per ms
variance = pick("svc_cv2") * sleep**2
overhead = {
    "load": rate * held,
    "R_without": 0.25 + wait_one(rate, 0.25),
    "R_with": sleep + pick("reply_us_mean") / 1000 + wait_one(rate, held, variance / held**2),
    "measured": sorted(r["R_mean"] for r in fast),
}

# How far runs as short as the measured ones (72,000 requests, the first 5% dropped) stray from that.
rng = np.random.default_rng(3)
short = []
for _ in range(100):
    n, w, total = 72_000, 0.0, 0.0
    gaps, sizes = rng.exponential(1 / rate, n), rng.exponential(sleep, n)
    for i, (g, s) in enumerate(zip(gaps.tolist(), sizes.tolist())):
        w = max(0.0, w - g)
        if i >= n // 20:
            total += w + s
        w += s + extra
    short.append(total / (n - n // 20) + pick("reply_us_mean") / 1000)
overhead["short_runs"] = {"p2.5": float(np.percentile(short, 2.5)), "p50": float(np.percentile(short, 50)), "p97.5": float(np.percentile(short, 97.5))}
print(json.dumps({
    "thousand_jobs_at_90": {"p5": float(np.percentile(means, 5)), "p50": float(np.percentile(means, 50)), "p95": float(np.percentile(means, 95))},
    "bursts_of_ten": bursts,
    "fast_server_at_90": overhead,
}, indent=1))
