"""Replays the benchmark's own requests against a model of its fast server.

pool_bench.c draws each run's arrivals and sizes from a seed, so the same
requests can be drawn again here and sent through queues.py.

usage: python3 replay_fast.py > replay_fast.json   (a few seconds)
"""
import json
import math
import os
from statistics import median

from queues import waits

here = os.path.dirname(os.path.abspath(__file__))
runs = [json.loads(line) for line in open(os.path.join(here, "results.jsonl"))]
MASK = 2**64 - 1


def requests(seed, load, n):
    """(arrival, size) in ms at the slow server, as client() in pool_bench.c draws them."""
    state = 0x9E3779B97F4A7C15 * (seed + 1) & MASK

    def expo(mean):
        nonlocal state
        state ^= state >> 12
        state ^= state << 25 & MASK
        state ^= state >> 27
        return -mean * math.log(1 - (state * 2685821657736338717 & MASK) / 2**64)

    now = 0
    for _ in range(n):
        now += expo(1 / (4 * load))
        yield now, expo(1)


def mean_response(jobs, extra):
    """Every request holds the fast server for its size / 4 and `extra` ms more, which its client doesn't see."""
    drop = len(jobs) // 20
    wait = list(waits((t, s / 4 + extra) for t, s in jobs))[drop:]
    return sum(w + s / 4 for w, (_, s) in zip(wait, jobs[drop:])) / len(wait)


out = {}
for load in (0.5, 0.7, 0.8, 0.9):
    rows = [r for r in runs if (r["mode"], r["dist"], r["rho"]) == ("fast", "exp", load)]
    row = {"without": [], "with": [], "measured": [], "extra_us": []}
    for r in rows:
        jobs = list(requests(r["seed"], load, r["n"]))
        # The time between requests was recorded at 80% and 90% load only; it was 11 us there.
        extra = r.get("turnaround_us", 11.0) + r["svc_overrun_us"]
        kept = jobs[len(jobs) // 20 :]
        asked = sum(s for _, s in kept) / len(kept) / 4
        assert abs(asked - r["svc_asked_mean"]) < 1e-6, (asked, r["svc_asked_mean"])
        row["without"].append(mean_response(jobs, 0))
        row["with"].append(mean_response(jobs, extra / 1000))
        row["measured"].append(r["R_mean"])
        row["extra_us"].append(extra)
    out[str(load)] = {k: {"runs": [round(x, 3) for x in v], "median": round(median(v), 3)} for k, v in row.items()}
    out[str(load)]["reply_us"] = [round(r["reply_us_mean"], 1) for r in rows if "reply_us_mean" in r]
print(json.dumps(out, indent=1))
