"""Independent replay of the DDP bucket cutter's queue model, for its test.

Reads the recorded gradient-ready times (ddp-buckets/replay.json, 100 MiB run)
and the gloo sweep (results-timing.json), fits alpha and beta by least squares
over the sweep's fit range, and for 30 random cuts of the 76 tensors computes
each bucket's launch (strict index order) and completion (one AllReduce at a
time, alpha + bytes/beta). Writes ddp-buckets.fixture.json.

Run from this directory: python3 -I ddp-buckets.gen.py
"""
import json, os, random

HERE = os.path.dirname(os.path.abspath(__file__))
replay = json.load(open(os.path.join(HERE, "../src/components/ddp-buckets/replay.json")))
timing = json.load(open(os.path.join(HERE, "../../../../content/ml/training-systems/distributed/data-parallelism/results-timing.json")))

lo, hi = timing["alpha_beta_fit"]["fit_range_bytes"]
pts = [(s["bytes"], s["median_ms"]) for s in timing["allreduce_sweep"] if lo <= s["bytes"] <= hi]
n = len(pts)
mx = sum(x for x, _ in pts) / n
my = sum(y for _, y in pts) / n
slope = sum((x - mx) * (y - my) for x, y in pts) / sum((x - mx) ** 2 for x, _ in pts)
fit = {"alpha_ms": my - slope * mx, "beta_bytes_per_ms": 1 / slope}

# The figure uses the rounded published fit; replay with those values.
alpha = timing["alpha_beta_fit"]["alpha_ms"]
beta = timing["alpha_beta_fit"]["bandwidth_GBps"] * 1e6

order = replay["configs"]["default"]["first_iteration_ready_order"]
ready = [replay["configs"]["100"]["ready"][p] for p in order]
size = [replay["bytes"][p] for p in order]
N = len(order)


def replay_cut(seams):
    bounds = [0] + [i + 1 for i in range(N - 1) if seams[i]] + [N]
    out = []
    launch_prev = float("-inf")
    free = float("-inf")
    for a, b in zip(bounds, bounds[1:]):
        r = max(ready[a:b])
        nbytes = sum(size[a:b])
        launch = max(r, launch_prev)
        begin = max(launch, free)
        finish = begin + alpha + nbytes / beta
        out.append([round(launch, 6), round(finish, 6), nbytes])
        launch_prev, free = launch, finish
    return {"seams": "".join("1" if x else "0" for x in seams), "buckets": out, "exposed": round(out[-1][1] - max(ready), 6)}


rng = random.Random(14)
cases = []
for k in range(30):
    p = rng.choice([0.02, 0.1, 0.3, 0.6, 0.95])
    cases.append(replay_cut([rng.random() < p for _ in range(N - 1)]))
cases.append(replay_cut([False] * (N - 1)))
cases.append(replay_cut([True] * (N - 1)))
json.dump({"fit": fit, "cases": cases}, open(os.path.join(HERE, "ddp-buckets.fixture.json"), "w"))
print("wrote", len(cases), "cases; fit", fit)
