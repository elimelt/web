"""Summarize the raw runs of run.py into results.json and the figure's data.ts.

Run from this directory after the sweep:
    python3 -I summarize.py RAW_DIR
It writes results.json here and
quartz-site/plugins/mdx/src/components/load-latency/data.ts.

Per sweep run (first 2 s of scheduled sends dropped as warm-up), in ms:
latency percentiles measured from the scheduled send time; throughput X and
utilization U = 1 - idle/wall from the server's own accounting, and the
utilization-law service time U / X against the mean drawn service time. For
the overload runs: per 250 ms bin of scheduled send time, the requests
completed and the mean latency of the requests scheduled in it.
"""

import csv
import glob
import json
import os
import sys

import numpy as np

WARMUP_NS = 2e9
HERE = os.path.dirname(os.path.abspath(__file__))
DATA_TS = os.path.join(HERE, "../../../../quartz-site/plugins/mdx/src/components/load-latency/data.ts")


def load_csv(path):
    with open(path) as f:
        rows = list(csv.reader(f))
    return np.array(rows[1:], dtype=np.int64)  # id,t_sched,t_sent,t_start,t_end,s_ns,t_recv


def sweep_run(raw, meta):
    d = load_csv(os.path.join(raw, meta["name"] + ".csv"))
    keep = d[:, 1] >= WARMUP_NS
    k = d[keep]
    lat = (k[:, 6] - k[:, 1]) / 1e6
    n_all, wall = meta["n"], meta["wall_ns"] / 1e9
    x = n_all / wall
    u = 1 - meta["idle_ns"] / meta["wall_ns"]
    spin = meta["spin_ns"] / n_all / 1e6
    return {
        "rho": round(meta["phases"][0][0] * meta["mean_us"] / 1e6, 2),
        "run": meta["seed"] // 1000,
        "n": int(len(lat)),
        "x": x,
        "u": u,
        "s_drawn_ms": float(d[:, 5].mean() / 1e6),
        "s_spin_ms": spin,
        "s_law_ms": u / x * 1e3,
        # wall time a request spent in service beyond its drawn service time:
        # the server was descheduled while spinning
        "preempted_frac": float((d[:, 4] - d[:, 3] - d[:, 5]).sum() / meta["wall_ns"]),
        "mean": float(lat.mean()),
        "p50": float(np.quantile(lat, 0.5)),
        "p90": float(np.quantile(lat, 0.9)),
        "p99": float(np.quantile(lat, 0.99)),
        "p999": float(np.quantile(lat, 0.999)),
        "max": float(lat.max()),
        # where time goes outside the queue, medians in microseconds
        "send_lag_us": float(np.median(k[:, 2] - k[:, 1]) / 1e3),
        "return_us": float(np.median(k[:, 6] - k[:, 4]) / 1e3),
        # latency of requests that found the server idle (no wait): to-server path
        "to_server_us_idle": float(np.median((k[:, 3] - k[:, 2])[(k[:, 3] - k[:, 2]) < 2e5]) / 1e3),
    }


def overload_run(raw, meta):
    d = load_csv(os.path.join(raw, meta["name"] + ".csv"))
    binw = 0.25e9
    end = d[:, 1].max()
    nb = int(end // binw) + 1
    sched_bin = (d[:, 1] // binw).astype(int)
    done_bin = (d[:, 4] // binw).astype(int)
    lat = (d[:, 6] - d[:, 1]) / 1e6
    bins = []
    for b in range(nb):
        m = sched_bin == b
        bins.append({
            "t": b * 0.25,
            "offered": int(m.sum()) * 4,
            "completed": int((done_bin == b).sum()) * 4,
            "mean_ms": float(lat[m].mean()) if m.any() else None,
            "max_ms": float(lat[m].max()) if m.any() else None,
        })
    # backlog drain: first scheduled time after the overload ends (7 s) at
    # which latency is back within 3x its pre-overload p99
    base = lat[d[:, 1] < 3e9]
    thresh = 3 * np.quantile(base, 0.99)
    after = (d[:, 1] >= 7e9)
    late = np.where(after & (lat > thresh))[0]
    drained_at = float(d[late[-1], 1] / 1e9) if len(late) else 7.0
    peak = int(np.argmax(lat))
    return {
        "seed": meta["seed"],
        "u": 1 - meta["idle_ns"] / meta["wall_ns"],
        "peak_latency_ms": float(lat[peak]),
        "peak_at_s": float(d[peak, 1] / 1e9),
        "max_throughput": max(b["completed"] for b in bins),
        "throughput_overload": float(((d[:, 4] >= 4e9) & (d[:, 4] < 7e9)).sum() / 3.0),
        "drained_at_s": drained_at,
        "pre_p99_ms": float(np.quantile(base, 0.99)),
        "bins": bins,
    }


def long_run(raw, meta):
    d = load_csv(os.path.join(raw, meta["name"] + ".csv"))
    keep = d[:, 1] >= WARMUP_NS
    k = d[keep]
    lat = (k[:, 6] - k[:, 1]) / 1e6
    win = ((k[:, 1] - WARMUP_NS) // 10e9).astype(int)
    windows = [float(np.quantile(lat[win == w], 0.99)) for w in range(9)]
    return {
        "seed": meta["seed"] // 1000,
        "u": 1 - meta["idle_ns"] / meta["wall_ns"],
        "n": int(len(lat)),
        "mean": float(lat.mean()),
        "p50": float(np.quantile(lat, 0.5)),
        "p99": float(np.quantile(lat, 0.99)),
        "window_p99": windows,
    }


def main():
    raw = sys.argv[1]
    metas = [json.load(open(p)) for p in sorted(glob.glob(os.path.join(raw, "*.json")))]
    sweep, overload, longs = {}, [], []
    for meta in metas:
        if meta["name"].startswith("long"):
            longs.append(long_run(raw, meta))
        elif meta["name"].startswith("overload"):
            overload.append(overload_run(raw, meta))
        else:
            sweep.setdefault(meta["dist"], []).append(sweep_run(raw, meta))
    for runs in sweep.values():
        runs.sort(key=lambda r: (r["rho"], r["run"]))
    out = {"sweep": sweep, "overload": overload, "long": longs}
    with open(os.path.join(HERE, "results.json"), "w") as f:
        json.dump(out, f, indent=1)

    # The figure's data: per distribution and load, each run's measured
    # utilization and latency statistics in ms, rounded to 3 significant digits.
    def r3(v):
        return float(f"{v:.3g}")
    fig = {}
    for dist, runs in sweep.items():
        pts = {}
        for r in runs:
            pts.setdefault(r["rho"], []).append(
                {k: r3(r[k]) for k in ["u", "mean", "p50", "p99", "p999"]})
        fig[dist] = [{"rho": rho, "runs": rs} for rho, rs in sorted(pts.items())]
    with open(DATA_TS, "w") as f:
        f.write("// Generated by content/systems/performance/latency-throughput-and-utilization-experiments/summarize.py\n")
        f.write("// from the open-loop sweep against the single-threaded test server (mean service time 1 ms).\n")
        f.write("// Per offered load rho: each run's measured utilization u and response-time statistics in ms.\n\n")
        f.write("import type { DistKey } from \"./model\";\n\n")
        f.write("export interface MeasuredRun { u: number; mean: number; p50: number; p99: number; p999: number }\n")
        f.write("export interface MeasuredLoad { rho: number; runs: MeasuredRun[] }\n\n")
        f.write("export const MEASURED: Record<DistKey, MeasuredLoad[]> = ")
        f.write(json.dumps(fig, separators=(",", ":")))
        f.write(";\n")


if __name__ == "__main__":
    main()
