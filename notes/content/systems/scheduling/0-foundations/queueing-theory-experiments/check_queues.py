"""Tests queues.py and computes the numbers the note takes from it.

- the formulas against pool_reference.json, sim_check.json and a simulation
- mean response of 1,000 jobs in a row at 90% load, 2,000 times
- how far the mean of 100,000 jobs strays at 90% and 95% load
- two servers with one line, or one of the two kept for long jobs

The fast server of results.jsonl is in replay_fast.py.

usage: python3 check_queues.py > check_queues.json   (a few seconds)
"""
import heapq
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

# The mean of 100,000 jobs at high load, against 10 S at 90% and 20 S at 95%.
def mean_responses(load, n, times, seed):
    rng = np.random.default_rng(seed)
    out = []
    for _ in range(times):
        first = rng.exponential(1 / (1 - load)) if rng.random() < load else 0.0
        steps = rng.exponential(1, n) - rng.exponential(1 / load, n)  # size, less the gap to the next arrival
        walk = first + np.concatenate(([0.0], np.cumsum(steps[:-1])))
        out.append((walk - np.minimum(np.minimum.accumulate(walk), 0)).mean() + 1)
    return np.array(out) * (1 - load)


spread = {}
for rho in (0.9, 0.95):
    r = mean_responses(rho, 100_000, 1000, 5)
    spread[str(rho)] = {"p2.5": float(np.percentile(r, 2.5)), "p97.5": float(np.percentile(r, 97.5))}


# One line, several servers, any sizes: a job goes to the server that is free first.
def one_line(gaps, sizes, servers):
    free, now, total = [0.0] * servers, 0.0, 0.0
    for g, s in zip(gaps.tolist(), sizes.tolist()):
        now += g
        start = max(now, heapq.heappop(free))
        total += start - now
        heapq.heappush(free, start + s)
    return total / len(gaps)


n = 1_000_000
rng = np.random.default_rng(2)
four = one_line(rng.exponential(1 / 3.2, n), rng.exponential(1, n), 4)
assert close(four, wait_many(3.2, 1, 4), 0.02), four

# Two servers at 90%: one line for both, or one server for the longer jobs, each with half the work.
# "mix": one job in twenty takes 10, the rest 0.5 / 0.95. "exp": the cut that halves the work.
split = {}
rng = np.random.default_rng(4)
short = 0.5 / 0.95
sizes = np.where(rng.random(n) < 0.05, 10.0, short)
waits_apart = {"short": wait_one(1.8 * 0.95, short, 0), "long": wait_one(1.8 * 0.05, 10, 0)}
split["mix"] = {
    "one_line": float(np.mean([one_line(rng.exponential(1 / 1.8, n), rng.permutation(sizes), 2) for _ in range(3)])),
    "split": 0.95 * waits_apart["short"] + 0.05 * waits_apart["long"],
    "split_by_kind": waits_apart,
}
best = float("inf")
for cut in np.arange(1.2, 2.6, 0.02):
    e = float(np.exp(-cut))
    work, square = 1 - e * (1 + cut), 2 - e * (cut**2 + 2 * cut + 2)  # of the jobs below the cut
    if 1.8 * max(work, 1 - work) >= 1:
        continue
    low, high = 1.8 * square / 2 / (1 - 1.8 * work), 1.8 * (2 - square) / 2 / (1 - 1.8 * (1 - work))
    best = min(best, (1 - e) * low + e * high)
split["exp"] = {"one_line": wait_many(1.8, 1, 2), "split_at_the_best_cut": best}

print(json.dumps({
    "thousand_jobs_at_90": {"p5": float(np.percentile(means, 5)), "p50": float(np.percentile(means, 50)), "p95": float(np.percentile(means, 95))},
    "hundred_thousand_jobs": spread,
    "bursts_of_ten": bursts,
    "two_servers_at_90": split,
}, indent=1))
