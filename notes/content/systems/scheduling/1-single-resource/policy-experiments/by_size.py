"""Data of the note's chart and the figures its text gives about the trace.

Load 0.9, five seeds, the same runs as run_trace.py --mode poisson: the means
come out equal to summary.json, which is checked. The ranges of job length are
finer at the long end than summary.json's.

    python3 by_size.py AzureFunctionsInvocationTraceForTwoWeeksJan2021.txt

prints what the text uses and writes the data.json of the figure. Ten policies by five seeds took some minutes on three processes.
"""
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from statistics import fmean

import numpy as np

import run_trace

HERE = Path(__file__).resolve().parent
NOTES = HERE.parents[4]
FIGURE = NOTES / "src/figures/systems/scheduling/1-single-resource/fifo-sjf-srpt-rr-and-mlfq/BySize/data.json"
SEEDS = range(1, 6)
# summary.json was made from an incomplete download: the first rows, up to here.
ROWS = 1_979_313
EDGES = [0, 30, 40, 50, 60, 70, 80, 90, 95, 99, 99.5, 99.9, 99.97, 100]
MINUTES = [60, 90, 120, 135, 150, 165, 180, 240, 300, 360, 390, 420, 480, 580]


def sizes(path):
    end, dur = np.loadtxt(path, delimiter=",", skiprows=1, usecols=(2, 3), max_rows=ROWS).T
    return np.maximum(dur, 0.0005)[np.argsort(end - dur, kind="stable")]


def one(job):
    path, policy, seed = job
    size = np.load(path)
    rng = np.random.default_rng(seed)
    size = size[rng.permutation(len(size))]
    arr = np.cumsum(rng.exponential(size.mean() / 0.9, len(size)))
    done = run_trace.POLICIES[policy](arr.tolist(), size.tolist(), np.random.default_rng(1000 + seed))
    took = np.asarray(done) - arr
    rank = np.empty(len(size))
    rank[np.argsort(size, kind="stable")] = np.arange(len(size)) / len(size) * 100
    ranges = [(rank >= a) & (rank < b) for a, b in zip(EDGES, EDGES[1:])]
    long = [(size >= a) & (size < b) for a, b in zip(MINUTES, MINUTES[1:])]
    ms = size <= 0.001
    return policy, {
        "mean": took.mean(),
        "time": [took[m].mean() for m in ranges],
        "long": [took[m].mean() for m in long],
        "ms_no_wait": (took[ms] - size[ms] < 1e-6).mean(),
        "ms_over_1s": (took[ms] - size[ms] > 1).mean(),
    }


def main():
    size = sizes(sys.argv[1])
    path = "/tmp/policy-sizes.npy"
    np.save(path, size)
    print(f"{len(size)} calls, mean {size.mean():.3f} s, longest {size.max()} s")
    for age in [0, 0.09, 0.431, 1.6, 5, 10, 14.4, 30, 60, 120]:
        rest = size[size > age]
        print(f"after {age} s: {len(rest) / len(size):.4f} still run, half of them for another {np.median(rest) - age:.3g} s")
    for x in [1.27, 14.4, 150, 390]:
        print(f"longer than {x} s: {(size > x).mean():.5f} of calls, {size[size > x].sum() / size.sum():.3f} of the work")

    known = json.load(open(HERE / "summary.json"))["poisson"]["0.9"]
    out = {p: [] for p in known}
    with ProcessPoolExecutor(3) as pool:
        for policy, r in pool.map(one, [(path, p, s) for p in known for s in SEEDS]):
            out[policy].append(r)
    avg = lambda p, k: fmean(r[k] for r in out[p])
    print("mean time by length in seconds", MINUTES)
    for p in out:
        assert abs(avg(p, "mean") / known[p]["mean_response"]["mean"] - 1) < 1e-9, p
        print(f"{p:13}", *(f"{fmean(r['long'][i] for r in out[p]):.0f}" for i in range(len(MINUTES) - 1)),
              f"| 1 ms calls: {avg(p, 'ms_no_wait'):.3f} don't wait, {avg(p, 'ms_over_1s'):.3f} wait over 1 s")

    g = lambda x: float(f"{x:.3g}")
    size = np.sort(size)
    cut = [round(e / 100 * len(size)) for e in EDGES]
    rows = [{
        "share": round(b - a, 3), "from": g(size[i]), "to": g(size[j - 1]), "size": g(size[i:j].mean()),
        "time": {p: g(fmean(r["time"][k] for r in out[p])) for p in out},
    } for k, (a, b, i, j) in enumerate(zip(EDGES, EDGES[1:], cut, cut[1:]))]
    data = {"mean": {p: g(avg(p, "mean")) for p in out}, "rows": rows}
    FIGURE.write_text(json.dumps(data, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
