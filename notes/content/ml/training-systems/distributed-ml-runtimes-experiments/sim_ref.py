"""Discrete-event model of ps_bench.py, used as the reference for the figure.

The model replays the exact per-iteration device times that ps_bench.py's
workers sleep for (same seeded NumPy streams) and assumes zero compute and
communication time. It applies the same rule: a worker about to start
iteration c reads once every worker's clock is >= c - s.

  python3 sim_ref.py --check runs-n4.jsonl ...   compare with measured runs
  python3 sim_ref.py --fixtures out.json         cases for the figure's test
"""

import argparse
import heapq
import json
import math
import sys

import numpy as np

from ps_bench import device_ms


def simulate(n, bound, aggregate, total, dur):
    """dur(w, c) -> ms for worker w's iteration c (0-based).

    Returns wall time (ms) at the total-th applied push, pushes per worker,
    the delay of every applied push, per-worker idle time (ms) and the
    (worker, start, end) spans of every iteration that finished.
    """
    clocks = [0] * n
    version = 0
    applied = 0
    agg = 0
    heap = []  # (time, worker, read_version, start)
    pending = {}  # worker -> time the pull was issued
    idle = [0.0] * n
    delays = []
    per_worker = [0] * n
    spans = []
    seq = 0

    def grant(w, t):
        nonlocal seq
        d = dur(w, clocks[w])
        heapq.heappush(heap, (t + d, seq, w, version, t))
        seq += 1

    for w in range(n):
        grant(w, 0.0)
    while True:
        t, _, w, read_v, start = heapq.heappop(heap)
        clocks[w] += 1
        spans.append((w, start, t))
        per_worker[w] += 1
        applied += 1
        if aggregate:
            delays.append(0)
            agg += 1
            if agg == n:
                agg = 0
                version += 1
        else:
            delays.append(version - read_v)
            version += 1
        if applied >= total:
            return {
                "wall_ms": t,
                "per_worker": per_worker,
                "delays": delays,
                "idle_ms": idle,
                "spans": spans,
            }
        pending[w] = t
        lo = min(clocks)
        for v in sorted(pending):
            if clocks[v] - lo <= bound:
                idle[v] += t - pending[v]
                del pending[v]
                grant(v, t)


def bench_durations(seed, scenario, n, max_iter):
    """The device times ps_bench.py's workers draw, in ms."""
    table = []
    for w in range(n):
        rng = np.random.default_rng([seed, w, 7])
        table.append([device_ms(rng, scenario, w, n) for _ in range(max_iter)])
    return table


def check(paths):
    out = []
    for path in paths:
        for line in open(path):
            r = json.loads(line)
            n = r["n"]
            bound = math.inf if r["mode"] == "async" else r["s"]
            table = bench_durations(r["seed"], r["scenario"], n, 4 * r["total_pushes"] // n + 50)
            sim = simulate(n, bound, r["mode"] == "bsp", r["total_pushes"], lambda w, c: table[w][c])
            dl = np.array(sim["delays"], dtype=float)
            out.append({
                "n": n, "mode": r["mode"], "s": r["s"], "scenario": r["scenario"], "seed": r["seed"],
                "measured_wall_s": r["wall_s"],
                "model_wall_s": round(sim["wall_ms"] / 1000, 4),
                "measured_over_model": round(r["wall_s"] * 1000 / sim["wall_ms"], 4),
                "measured_delay_mean": r["delay_mean"], "model_delay_mean": round(float(dl.mean()), 3),
                "measured_delay_max": r["delay_max"], "model_delay_max": int(dl.max()),
                "measured_per_worker": r["per_worker_pushes"], "model_per_worker": sim["per_worker"],
            })
    json.dump(out, sys.stdout, indent=1)
    sys.stdout.write("\n")


def fixtures(path):
    """Small cases with explicit duration tables for the JS test."""
    cases = []
    rng = np.random.default_rng(42)
    for n, bound, agg, total in [(2, 0, True, 20), (3, 1, False, 30), (4, 2, False, 40),
                                 (4, math.inf, False, 40), (5, 0, False, 25), (6, 3, False, 60)]:
        iters = total + 5
        table = (20 * np.exp(0.25 * rng.standard_normal((n, iters)))).round(3)
        table[n - 1] *= 2  # one persistent straggler
        sim = simulate(n, bound, agg, total, lambda w, c: float(table[w][c]))
        cases.append({
            "n": n, "bound": None if bound == math.inf else bound, "aggregate": agg, "total": total,
            "durations": table.tolist(),
            "wall_ms": round(sim["wall_ms"], 6), "per_worker": sim["per_worker"],
            "delays": sim["delays"], "idle_ms": [round(x, 6) for x in sim["idle_ms"]],
        })
    json.dump(cases, open(path, "w"))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", nargs="*")
    ap.add_argument("--fixtures")
    a = ap.parse_args()
    if a.check:
        check(a.check)
    if a.fixtures:
        fixtures(a.fixtures)
