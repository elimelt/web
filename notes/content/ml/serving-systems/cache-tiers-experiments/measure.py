"""All timings of the note, in one run of about five minutes. The machine has to be idle.

  python measure.py [--small] [--dir where/to/put/2GiB]     # writes results.json

peak     matrix multiplication alone, one thread
prefill  K,V per second when a whole prompt is read at once, by prompt length
disk     random reads past the page cache, by piece size, 1 and 16 at a time
race     one 2,048-token prompt filled from both ends (meet.py), loader held to
         a multiple of the compute rate
"""
import argparse
import json
import mmap
import os
import platform
import statistics as st
import threading
import time
import numpy as np
import torch
from meet import Prompt, fill
from model import Model

ap = argparse.ArgumentParser()
ap.add_argument("--small", action="store_true")
ap.add_argument("--dir", default="/tmp")
args = ap.parse_args()
here = os.path.dirname(os.path.abspath(__file__))
m = Model()
reps = 1 if args.small else 5
summary = lambda xs: dict(median=st.median(xs), low=min(xs), high=max(xs), runs=len(xs))


def peak():
    a = torch.randn(1024, 1024)
    a @ a
    t = time.perf_counter()
    for _ in range(20):
        a @ a
    return 20 * 2 * 1024**3 / (time.perf_counter() - t)


def prefill(n):
    x = torch.randn(n, m.d)
    t = time.perf_counter()
    for i in range(m.layers):
        x, _, _ = m.layer(i, x)
    return time.perf_counter() - t


def disk(path, size, at_once, seconds, rng):
    """Bytes per second of random, aligned, uncached reads of `size` bytes."""
    f = os.open(path, os.O_RDONLY | os.O_DIRECT)
    slots = os.fstat(f).st_size // size
    end, read = time.perf_counter() + seconds, [0] * at_once
    places = [rng.integers(slots, size=200_000) for _ in range(at_once)]

    def work(k):
        buf = mmap.mmap(-1, size)
        for j in places[k]:
            if time.perf_counter() > end:
                break
            read[k] += os.preadv(f, [buf], int(j) * size)

    t = time.perf_counter()
    ts = [threading.Thread(target=work, args=(k,)) for k in range(at_once)]
    [x.start() for x in ts]
    [x.join() for x in ts]
    t = time.perf_counter() - t
    os.close(f)
    return sum(read) / t


res = dict(machine=dict(date=time.strftime("%Y-%m-%d %H:%M", time.gmtime()), cpu=next(l.split(":")[1].strip() for l in open("/proc/cpuinfo") if "model name" in l),
                        kernel=platform.release(), torch=torch.__version__, numpy=np.__version__, load=os.getloadavg()[0]),
           model=dict(params=m.params, kv_bytes_per_token=m.kv_bytes))

peaks = [peak() for _ in range(reps)]
res["peak_flops"] = summary(peaks)
res["peak_kv_bytes_per_s"] = st.median(peaks) / (2 * m.params) * m.kv_bytes

lengths = [64, 128] if args.small else [64, 256, 1024, 2048, 4096]
prefill(64)
runs = {n: [] for n in lengths}
for r in range(reps):
    for n in lengths:
        runs[n].append(prefill(n))
res["prefill"] = {n: dict(seconds=summary(ts), kv_bytes_per_s=n * m.kv_bytes / st.median(ts)) for n, ts in runs.items()}

path = os.path.join(args.dir, "kv-tier-blob")
block = np.random.default_rng(0).bytes(1 << 26)
with open(path, "wb") as f:
    for i in range(1 if args.small else 32):
        f.write(block)
    f.flush()
    os.fsync(f.fileno())
sizes = [4096 << k for k in range(0, 12)]
rng = np.random.default_rng(1)
got = {(q, s): [] for q in (1, 16) for s in sizes}
for r in range(reps):
    for q, s in got:
        got[q, s].append(disk(path, s, q, 0.05 if args.small else 0.4, rng))
res["disk"] = {q: {s: summary(got[q, s]) for s in sizes} for q in (1, 16)}
os.remove(path)

n = 128 if args.small else 2048
p = Prompt(m, n, n // 16, os.path.join(args.dir, "kv-tier-prompt"))
p.store()
alone = [fill(p) for _ in range(min(3, reps))]
c = st.median(t for t, _ in alone)
race = dict(tokens=n, piece=p.piece, compute_alone=summary([t for t, _ in alone]), compute_log=alone[0][1], ratios={})
for ratio in (0.25, 0.5, 1, 2, 4):
    rate = ratio * n * m.kv_bytes / c
    out = dict(load_alone=c / ratio, rates_add=c / (1 + ratio))
    for name, redo in (("redo", True), ("claim", False)):
        rr = sorted([fill(p, rate=rate, redo=redo) for _ in range(min(3, reps))], key=lambda z: z[0])
        out[name] = dict(seconds=summary([t for t, _ in rr]), log=rr[len(rr) // 2][1])
    race["ratios"][ratio] = out
os.remove(p.path)
res["race"] = race
res["machine"]["load_after"] = os.getloadavg()[0]
with open(os.path.join(here, "results-small.json" if args.small else "results.json"), "w") as f:
    json.dump(res, f, indent=1)

mb = lambda x: f"{x / 1e6:.1f} MB/s"
print("peak", f"{st.median(peaks) / 1e9:.0f} GFLOP/s =", mb(res["peak_kv_bytes_per_s"]))
for k, v in res["prefill"].items():
    print("prefill", k, f"{v['seconds']['low']:.3f} {v['seconds']['median']:.3f} {v['seconds']['high']:.3f} s", mb(v["kv_bytes_per_s"]))
for q in (1, 16):
    print("disk", q, " ".join(f"{s >> 10}K:{v['median'] / 1e6:.0f}({v['low'] / 1e6:.0f}-{v['high'] / 1e6:.0f})" for s, v in res["disk"][q].items()))
print("compute alone", race["compute_alone"])
for k, v in race["ratios"].items():
    print("race", k, f"load alone {v['load_alone']:.2f} rates add {v['rates_add']:.2f}", *(f"{x} {v[x]['seconds']['median']:.2f} ({v[x]['seconds']['low']:.2f}-{v[x]['seconds']['high']:.2f})" for x in ("redo", "claim")))
