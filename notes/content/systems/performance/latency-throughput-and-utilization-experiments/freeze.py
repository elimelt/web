"""What one freeze does to a server that is already 50, 80 or 90% busy.

Nothing here is timed. The arrival times of the recorded runs (client.c)
are rebuilt from their seeds, and waits() below computes how long each
request waits, with and without a freeze. Run from this directory:
    python3 -I freeze.py > freeze_reference.json
freeze_test.py checks waits() against a clock that ticks through the queue,
and the rebuilt arrivals against the request counts in results.json.
Needs numpy, for the percentiles.
"""

import json
import math
import os

import numpy as np

MASK = (1 << 64) - 1
HERE = os.path.dirname(os.path.abspath(__file__))


def waits(arrivals, work, freeze_at, freeze):
    """Milliseconds each request waits before it is served."""
    free = 0  # when the server has nothing left to do
    out = []
    for arrival, ms in zip(arrivals, work):
        if freeze and arrival >= freeze_at:
            free = max(free, freeze_at) + freeze
            freeze = 0
        start = max(arrival, free)
        out.append(start - arrival)
        free = start + ms
    return out


def units(seed):
    """splitmix64 as doubles in (0, 1], as in client.c and server.c."""
    state = seed & MASK
    while True:
        state = (state + 0x9E3779B97F4A7C15) & MASK
        z = state
        z = ((z ^ (z >> 30)) * 0xBF58476D1CE4E5B9) & MASK
        z = ((z ^ (z >> 27)) * 0x94D049BB133111EB) & MASK
        z ^= z >> 31
        yield ((z >> 11) + 1) / 9007199254740992.0


def arrivals_of(seed, phases):
    """The client's Poisson schedule in ms; phases are (requests/s, s)."""
    u = units(seed * 7919 + 13)
    t = end = 0.0
    out = []
    for rate, secs in phases:
        end += secs * 1e9
        while True:
            t += -math.log(next(u)) / rate * 1e9
            if t >= end:
                t = end
                break
            out.append(t / 1e6)
    return out


def work_of(dist, seed, n):
    """The server's drawn service times in ms."""
    u = units(seed)
    if dist == "const":
        return [1.0] * n
    if dist == "exp":
        return [-math.log(next(u)) for _ in range(n)]
    return [0.5 if next(u) <= 0.9 else 5.5 for _ in range(n)]


def recorded(dist, load, run):
    """Arrivals and work of one run of the sweep, as run.py seeded it."""
    seed = run * 1000 + int(load * 100)
    a = arrivals_of(seed, [(load * 1000, 20 if load < 0.45 else 12)])
    return a, work_of(dist, seed, len(a))


def aftermath(arrivals, work, freeze_at, freeze):
    """(ms until nobody waits longer than they would have, requests late).

    The two servers agree again once the frozen one has caught up, which
    takes until the other has been idle for `freeze` ms in total."""
    free = 0
    owed = freeze
    late = 0
    for arrival, ms in zip(arrivals, work):
        idle_from = max(free, freeze_at)
        if arrival > idle_from:
            if arrival - idle_from >= owed:
                return idle_from + owed - freeze_at, late
            owed -= arrival - idle_from
        free = max(free, arrival) + ms
        late += free > freeze_at
    return None


def p99(values):
    return float(np.quantile(values, 0.99))


def main():
    out = {}

    # 100 ms freezes, every 10 ms from 0.5 to 9 s, in all three runs
    out["placements"] = {}
    for load in (0.5, 0.8, 0.9):
        got = []
        for run in (1, 2, 3):
            a, w = recorded("const", load, run)
            got += [aftermath(a, w, at, 100) for at in range(500, 9000, 10)]
        ms = np.array([g[0] for g in got])
        out["placements"][load] = {
            "n": len(got), "mean_ms": ms.mean(), "late_mean": np.mean([g[1] for g in got]),
            "p5_p95": list(np.percentile(ms, [5, 95])), "min_max": [ms.min(), ms.max()]}

    # the runs drawn in the figure, for its test
    out["figure"] = []
    for load in (0.5, 0.8, 0.9):
        a, w = recorded("const", load, 1)
        for at in range(3000, 5001, 125):
            ms, late = aftermath(a, w, at, 100)
            out["figure"].append({"load": load, "at": at, "ms": round(ms, 6), "late": late})

    # recorded p99 against the same requests without any interruption
    with open(os.path.join(HERE, "results.json")) as f:
        res = json.load(f)
    out["rebuilt_p99"] = {}
    ratios, lost = [], []
    for dist, runs in res["sweep"].items():
        for r in runs:
            a, w = recorded(dist, r["rho"], r["run"])
            lat = [x + s for t, x, s in zip(a, waits(a, w, 0, 0), w) if t >= 2000]
            ratios.append(r["p99"] / p99(lat))
            lost.append(r["preempted_frac"])
            if r["rho"] == 0.9:
                out["rebuilt_p99"][f"{dist} run {r['run']}"] = {
                    "rebuilt": p99(lat), "recorded": r["p99"], "share_descheduled": r["preempted_frac"]}
    out["all_99_runs"] = {"median_ratio": float(np.median(ratios)),
                          "correlation_with_time_lost": float(np.corrcoef(ratios, lost)[0, 1])}

    # simulated: a 100 ms freeze once a minute for five hours, 1 ms requests
    rng = np.random.default_rng(1)
    out["freeze_each_minute"] = {}
    for load in (0.5, 0.9):
        n = int(load * 1000 * 18000)
        a = np.cumsum(rng.exponential(1 / load, n))
        at = np.arange(30_000, a[-1], 60_000)
        jobs = np.concatenate([a, at])
        size = np.concatenate([np.ones(n), np.full(len(at), 100.0)])
        order = np.argsort(jobs, kind="stable")
        t, s = jobs[order], size[order]

        def latency(s):
            before = np.concatenate([[0], np.cumsum(s)[:-1]])
            free = np.maximum.accumulate(t - before)  # start = free + before
            return (free + before - t + s)[order < n]
        calm, frozen = latency(np.where(s == 100, 0, s)), latency(s)
        out["freeze_each_minute"][load] = {
            "p50": [float(np.median(calm)), float(np.median(frozen))],
            "p99": [p99(calm), p99(frozen)], "share_late": float(np.mean(frozen - calm > 1e-6))}
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
