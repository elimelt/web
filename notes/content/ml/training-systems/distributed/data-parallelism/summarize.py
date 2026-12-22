"""Summarizes the runs in runs/ into results.json and writes the figure's
replay data (quartz-site/plugins/mdx/src/components/ddp-buckets/replay.json).

Also checks that the bucket layout DDP used after its first iteration is the
one reducer.cpp's rule produces from the gradient-ready order of the first
iteration (rebuild_buckets -> compute_bucket_assignment_by_size), written out
again here.

Run (from notes/): python3 content/ml/training-systems/distributed/data-parallelism/summarize.py
"""

import glob
import gzip
import json
import os
import statistics as st

HERE = os.path.dirname(os.path.abspath(__file__))
RUNS = os.path.join(HERE, "runs")
NOTES = os.path.abspath(os.path.join(HERE, "../../../../.."))
FIG = os.path.join(NOTES, "quartz-site/plugins/mdx/src/components/ddp-buckets/replay.json")
MiB = 1024 * 1024
CAPS = ["default", "default-last", "0.25", "1", "5", "25", "100"]


def load(seed, rank=0):
    """Raw per-rank records; bucket_timing.py writes .json, run_timing.sh gzips it."""
    path = os.path.join(RUNS, f"timing-s{seed}.r{rank}.json")
    if os.path.exists(path):
        with open(path) as f:
            return json.load(f)
    with gzip.open(path + ".gz", "rt") as f:
        return json.load(f)


def layout_rule(order, sizes, limits):
    """reducer.cpp compute_bucket_assignment_by_size on tensors given in ready order:
    append each tensor; close the bucket once its size reaches the current limit,
    then move to the next limit (the last one repeats)."""
    buckets, cur, size, li = [], [], 0, 0
    for i in order:
        cur.append(i)
        size += sizes[i]
        if size >= limits[li]:
            buckets.append(cur)
            cur, size = [], 0
            li = min(li + 1, len(limits) - 1)
    if cur:
        buckets.append(cur)
    return buckets


def limits_for(cap, last_small):
    if cap == "default":
        return [1 * MiB, 25 * MiB]
    c = int(float(cap) * MiB)
    return [c, c]


def predicted(run, cap):
    sizes = run["bytes"]
    r0 = run["records"][cap][0]["ready"]
    order = sorted(range(len(r0)), key=lambda i: r0[i])
    last_small = cap == "default-last"
    lim = limits_for("default" if last_small else cap, last_small)
    if last_small:  # DDP_SET_LAST_BUCKET_CAP=1: assign on the reversed order, then reverse
        b = layout_rule(order[::-1], sizes, lim)
        return [x for x in b[::-1]]
    return layout_rule(order, sizes, lim)


def step_metrics(s):
    ready = [t for t in s["ready"] if t is not None] or [s["bwd1"]]
    last_ready = max(ready)
    first_ready = min(ready)
    out = {
        "step": s["end"] - s["t0"],
        "forward": s["bwd0"] - s["t0"],
        "backward": s["bwd1"] - s["bwd0"],
        "compute_span": last_ready - s["bwd0"],
        "exposed": s["bwd1"] - last_ready,
        "wchar": s["wchar"],
        "buckets": len(s["buckets"]),
    }
    if s["buckets"]:
        b = s["buckets"]
        out["first_launch"] = b[0]["launch"] - s["bwd0"]
        out["first_ready"] = first_ready - s["bwd0"]
        out["last_bucket_launch_after_last_ready"] = b[-1]["launch"] - last_ready
        out["last_bucket_duration"] = b[-1]["finish"] - b[-1]["launch"]
        # time with at least one AllReduce in flight
        iv = sorted((x["launch"], x["finish"]) for x in b)
        busy, cs, ce = 0.0, iv[0][0], iv[0][1]
        for a, e in iv[1:]:
            if a > ce:
                busy += ce - cs
                cs, ce = a, e
            else:
                ce = max(ce, e)
        busy += ce - cs
        out["comm_busy"] = busy
        out["comm_end_minus_bwd1"] = b[-1]["finish"] - s["bwd1"]
    return out


def summarize(values):
    """Mean of per-seed medians and the range of per-seed medians, in ms."""
    meds = [st.median(v) * 1000 for v in values]
    return {"mean": round(st.mean(meds), 2), "min": round(min(meds), 2), "max": round(max(meds), 2)}


res = {"configs": {}}
sweep = json.load(open(os.path.join(RUNS, "sweep.json")))
res["env"] = sweep["env"]
res["allreduce_sweep"] = [
    {"bytes": r["bytes"], "median_ms": round(st.median(r["times"]) * 1000, 4),
     "p10_ms": round(sorted(r["times"])[1] * 1000, 4), "p90_ms": round(sorted(r["times"])[-2] * 1000, 4)}
    for r in sweep["rows"]
]
# least-squares fit T = a + S/b over sizes >= 64 KiB
xs = [r["bytes"] for r in sweep["rows"] if r["bytes"] >= 65536]
ys = [st.median(r["times"]) for r in sweep["rows"] if r["bytes"] >= 65536]
n = len(xs)
mx, my = sum(xs) / n, sum(ys) / n
slope = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / sum((x - mx) ** 2 for x in xs)
alpha = my - slope * mx
res["alpha_beta_fit"] = {"alpha_ms": round(alpha * 1000, 4), "bandwidth_GBps": round(1 / slope / 1e9, 4),
                         "fit_range_bytes": [min(xs), max(xs)]}
small = [st.median(r["times"]) for r in sweep["rows"] if r["bytes"] <= 16384]
res["alpha_beta_fit"]["small_message_median_ms"] = round(st.mean(small) * 1000, 4)

SEEDS = sorted(int(os.path.basename(f).split("-s")[1].split(".")[0]) for f in glob.glob(os.path.join(RUNS, "timing-s*.r0.json*")))
res["seeds"] = SEEDS
res["load1"] = {}
for mode in ("local", "comm"):
    per_seed = {}
    for seed in SEEDS:
        r0 = load(seed)
        ms = [step_metrics(s) for s in r0["records"][mode][1 + r0["warmup"]:]]
        for k in ("step", "backward"):
            per_seed.setdefault(k, []).append([m[k] for m in ms])
    res[mode] = {k: summarize(v) for k, v in per_seed.items()}

fig = {"configs": {}}
for cap in CAPS:
    per = {}
    layout_ok = True
    first_iter_buckets = set()
    for seed in SEEDS:
        runs = [load(seed, r) for r in range(4)]
        r0 = runs[0]
        warm = r0["warmup"]
        first_iter_buckets.add(len(r0["records"][cap][0]["buckets"]))
        pred = predicted(r0, cap)
        for run in runs:
            for s in run["records"][cap][1:]:
                if [b["params"] for b in s["buckets"]] != pred:
                    layout_ok = False
        ms = [step_metrics(s) for s in r0["records"][cap][1 + warm:]]
        for k in ms[0]:
            per.setdefault(k, []).append([m[k] for m in ms])
        res["load1"].setdefault(str(seed), [min(s["load1"] for s in r0["records"][cap]), max(s["load1"] for s in r0["records"][cap])])
    meas = r0["records"][cap][1 + warm]
    sizes_mib = [round(sum(r0["bytes"][i] for i in b["params"]) / MiB, 3) for b in meas["buckets"]]
    entry = {k: summarize(v) for k, v in per.items() if k not in ("buckets", "wchar")}
    entry["buckets"] = per["buckets"][0][0]
    entry["bucket_MiB"] = sizes_mib
    entry["first_iteration_buckets"] = sorted(first_iter_buckets)
    entry["layout_matches_rule"] = layout_ok
    entry["wchar_MiB"] = round(st.median(per["wchar"][0]) / MiB, 3)
    res["configs"][cap] = entry

    # figure: first seed, rank 0, the measured step whose backward time is the median
    r0 = load(SEEDS[0], 0)
    steps = r0["records"][cap][1 + r0["warmup"]:]
    order = sorted(steps, key=lambda s: s["bwd1"] - s["bwd0"])
    s = order[len(order) // 2]
    base = s["bwd0"]
    ms = lambda t: round((t - base) * 1000, 2)  # noqa: E731
    fig["configs"][cap] = {
        "forward_ms": round((s["bwd0"] - s["t0"]) * 1000, 2),
        "bwd_end": ms(s["bwd1"]),
        "step_end": ms(s["end"]),
        "ready": [ms(t) for t in s["ready"]],
        "first_iteration_ready_order": sorted(range(len(r0["bytes"])), key=lambda i: r0["records"][cap][0]["ready"][i]),
        "buckets": [{"params": b["params"], "launch": ms(b["launch"]), "finish": ms(b["finish"])} for b in s["buckets"]],
        "summary": {k: entry[k] for k in ("step", "backward", "exposed", "buckets")},
    }
fig["names"] = r0["names"]
fig["bytes"] = r0["bytes"]
fig["local_backward_ms"] = res["local"]["backward"]
fig["comm_only_ms"] = res["comm"]["step"]
fig["env"] = {"torch": res["env"]["torch"], "python": res["env"]["python"], "tokens_per_rank": r0["tokens"]}

with open(os.path.join(HERE, "results-timing.json"), "w") as f:
    json.dump(res, f, indent=1)
os.makedirs(os.path.dirname(FIG), exist_ok=True)
with open(FIG, "w") as f:
    json.dump(fig, f, separators=(",", ":"))
print(json.dumps({k: v for k, v in res.items() if k != "allreduce_sweep"}, indent=1))
for r in res["allreduce_sweep"]:
    print(r)
