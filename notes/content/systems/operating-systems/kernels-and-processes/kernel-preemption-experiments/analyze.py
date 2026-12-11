#!/usr/bin/env python3
"""Summarize the runs written by run.py and build the figure's data.

usage: python3 analyze.py RUNDIR
Writes summary.json beside this script and the figure's data module
notes/quartz-site/plugins/mdx/src/components/preempt-timeline/data.ts.

Prediction for PREEMPT_NONE (process_vm_readv cases): the kernel handles each
iovec in batches of at most 4 MiB. A batch first pins its pages, calling
cond_resched() once per page, then copies them with no preemption point. A
wakeup that lands during the copy waits for the rest of it; one that lands
while pages are being pinned waits almost nothing. The model takes:
  - batch durations from the measured call times (each call's time divided by
    its number of batches), weighted by duration, since a wakeup at a random
    instant is more likely to land in a long batch;
  - the pinning share of a batch as PIN_FRACTION, from pincost.txt, where a
    4 MiB process_vm_readv() took 6 to 11% longer than a user-space memcpy of
    the same 4 MiB (difference of medians, three runs);
  - the fixed part of the latency (timer interrupt, wakeup, switch) from the
    16 KiB runs, whose batches take under 2 us but which move as much memory.
Under full or lazy preemption an RT wakeup preempts at the interrupt exit, so
the model predicts that 16 KiB distribution for every size."""
import glob, json, os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
DATA_TS = os.path.normpath(os.path.join(HERE, "../../../../../quartz-site/plugins/mdx/src/components/preempt-timeline/data.ts"))
CAP = 4 << 20  # PVM_MAX_USER_PAGES (1024) * PAGE_SIZE: one pin-and-copy batch
TOTAL = 64 << 20  # bytes per call, in at most MAX_IOV iovecs
MAX_IOV = 1024
BASE = "pvread-16k"
PIN_FRACTION = 0.10

def load(path):
    return np.fromfile(path, dtype=np.uint32).astype(np.float64) / 1e3  # microseconds

def q(x, p):
    return round(float(np.percentile(x, p)), 1)

def main():
    rd = sys.argv[1]
    runs = json.load(open(os.path.join(rd, "runs.json")))
    cases = {}
    for r in runs:
        cases.setdefault(r["case"], []).append(r)
    out = {"cases": [], "pvread": []}
    pooled = {}
    for name, rs in cases.items():
        lats, per = [], []
        ops = []
        for r in rs:
            lat = load(os.path.join(rd, f"{name}-r{r['rep']}.lat"))
            lats.append(lat)
            op = load(os.path.join(rd, f"{name}-r{r['rep']}.op")) if r["mode"] else np.array([])
            ops.append(op)
            per.append(dict(rep=r["rep"], n=int(lat.size), p50=q(lat, 50), p99=q(lat, 99), p999=q(lat, 99.9), max=round(float(lat.max()), 1),
                            steal_ms=r["steal_ms"], op_n=int(op.size), op_p50_ms=round(float(np.median(op)) / 1e3, 3) if op.size else None))
        lat = np.concatenate(lats); op = np.concatenate(ops) if any(o.size for o in ops) else np.array([])
        pooled[name] = lat
        out["cases"].append(dict(case=name, mode=rs[0]["mode"], size=rs[0]["size"], runs=per, n=int(lat.size),
                                 p50_pooled=q(lat, 50), p99_pooled=q(lat, 99), p999_pooled=q(lat, 99.9), max_pooled=round(float(lat.max()), 1),
                                 op_p50_ms=round(float(np.median(op)) / 1e3, 3) if op.size else None,
                                 op_max_ms=round(float(op.max()) / 1e3, 3) if op.size else None))
    base = pooled[BASE]
    spin = pooled["spin"]
    rng = np.random.default_rng(1)
    grid = np.round(np.geomspace(5, 5000, 46), 2)
    fig = []
    for c in out["cases"]:
        if c["mode"] != "pvread":
            continue
        name, size = c["case"], c["size"]
        batches = min(TOTAL // size, MAX_IOV) * -(-size // CAP)
        ops = np.concatenate([load(os.path.join(rd, f"{name}-r{k['rep']}.op")) for k in c["runs"]])
        t_batch = float(np.median(ops)) / batches
        lat = pooled[name]
        m = 400000
        per = ops / batches
        dur = rng.choice(per, m, p=per / per.sum())
        at = rng.uniform(0, 1, m) * dur
        wait = np.where(at < PIN_FRACTION * dur, 0.0, dur - at)
        pred = rng.choice(base, m) + wait
        row = dict(size=size, batch_bytes=min(size, CAP), batch_us=round(t_batch, 1), p50_pooled=c["p50_pooled"], p99_pooled=c["p99_pooled"],
                   max_pooled=c["max_pooled"], pred_p50=q(pred, 50), pred_p99=q(pred, 99))
        out["pvread"].append(row)
        ccdf = lambda x: [float(f"{v:.4g}") for v in (x[None, :] > grid[:, None]).mean(axis=1)]
        fig.append(dict(size=size, batch=min(size, CAP), batch_us=row["batch_us"], p50=row["p50_pooled"], p99=row["p99_pooled"],
                        pred_p50=row["pred_p50"], pred_p99=row["pred_p99"], n=int(lat.size), measured=ccdf(lat), none=ccdf(pred)))
    out["baseline"] = dict(case=BASE, p50=q(base, 50), p99=q(base, 99), max=round(float(base.max()), 1))
    out["baseline_spin"] = dict(p50=q(spin, 50), p99=q(spin, 99), max=round(float(spin.max()), 1))
    json.dump(out, open(os.path.join(HERE, "summary.json"), "w"), indent=1)
    spin_ccdf = [float(f"{v:.4g}") for v in (base[None, :] > grid[:, None]).mean(axis=1)]
    with open(DATA_TS, "w") as f:
        f.write("// Generated by kernel-preemption-experiments/analyze.py from the runs\n"
                "// summarized in summary.json beside the note: for each process_vm_readv\n"
                "// iovec size, the fraction of RT wakeups later than each grid latency\n"
                "// (microseconds), measured under PREEMPT_NONE and predicted by the model;\n"
                "// `full` is the 16 KiB measurement, which the model predicts for full and\n"
                "// lazy preemption. The tests check it against summary.json.\n\n")
        f.write("export interface SizeData { size: number; batch: number; batch_us: number; p50: number; p99: number; pred_p50: number; pred_p99: number; n: number; measured: number[]; none: number[] }\n")
        f.write("export const DATA: { grid: number[]; full: number[]; sizes: SizeData[] } = ")
        f.write(json.dumps(dict(grid=[float(g) for g in grid], full=spin_ccdf, sizes=fig), separators=(",", ":")))
        f.write(";\n")
    for c in out["cases"]:
        print(f"{c['case']:14s} p50 {c['p50_pooled']:7.1f} p99 {c['p99_pooled']:8.1f} p99.9 {c['p999_pooled']:8.1f} max {c['max_pooled']:8.1f} op_p50 {c['op_p50_ms']} ms op_max {c['op_max_ms']} steal {[r['steal_ms'] for r in c['runs']]}")
    for r in out["pvread"]:
        print(r)

if __name__ == "__main__":
    main()
