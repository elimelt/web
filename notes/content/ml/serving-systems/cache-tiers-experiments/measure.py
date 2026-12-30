"""All timings of the note. The machine has to be idle.

  python measure.py [--only disk|race] [--small] [--dir where/to/put/2GiB]     # updates results.json

disk     random reads past the page cache, one at a time, by the size of a read
race     one 4,096-token prompt: read whole, computed in chunks of 512 tokens, and
         filled from both ends (meet.py) with the loader held to a multiple of the
         rate at which the chunks are computed
"""
import argparse
import json
import mmap
import os
import platform
import statistics as st
import time
import numpy as np
import torch
from meet import Prompt, fill
from model import Model

ap = argparse.ArgumentParser()
ap.add_argument("--small", action="store_true")
ap.add_argument("--only", choices=("disk", "race"))
ap.add_argument("--dir", default="/tmp")
args = ap.parse_args()
here = os.path.dirname(os.path.abspath(__file__))
reps = 1 if args.small else 5
summary = lambda xs: dict(median=st.median(xs), low=min(xs), high=max(xs), runs=len(xs))
now = lambda: time.strftime("%Y-%m-%d %H:%M", time.gmtime())


def read(path, size, seconds, rng):
    """Bytes per second of random, aligned, uncached reads of `size` bytes, one at a time."""
    f = os.open(path, os.O_RDONLY | os.O_DIRECT)
    buf, done = mmap.mmap(-1, size), 0
    places = rng.integers(os.fstat(f).st_size // size, size=200_000)
    t = time.perf_counter()
    for j in places:
        if time.perf_counter() > t + seconds:
            break
        done += os.preadv(f, [buf], int(j) * size)
    t = time.perf_counter() - t
    os.close(f)
    return done / t


def disk():
    path = os.path.join(args.dir, "kv-tier-blob")
    block = np.random.default_rng(0).bytes(1 << 26)
    with open(path, "wb") as f:
        for i in range(1 if args.small else 32):
            f.write(block)
        f.flush()
        os.fsync(f.fileno())
    rng = np.random.default_rng(1)
    got = {4096 << k: [] for k in range(12)}
    for r in range(reps):
        for s in got:
            got[s].append(read(path, s, 0.05 if args.small else 0.4, rng))
    os.remove(path)
    return dict(date=now(), load=os.getloadavg()[0], bytes_per_s={s: summary(v) for s, v in got.items()})


def race():
    m = Model()
    n = 512 if args.small else 4096
    p = Prompt(m, n, n // 32, 4, os.path.join(args.dir, "kv-tier-prompt"))

    def whole():
        x, t = p.x, time.perf_counter()
        for i in range(m.layers):
            x, _, _ = m.layer(i, x)
        return time.perf_counter() - t

    out = dict(date=now(), load=os.getloadavg()[0], params=m.params, kv_bytes_per_token=m.kv_bytes, tokens=n, piece=p.piece, chunk=p.chunk * p.piece)
    p.store()
    one, alone = [], []
    for _ in range(reps):
        one.append(whole())
        alone.append(fill(p))
    alone.sort(key=lambda z: z[0])
    c = alone[len(alone) // 2][0]
    out |= dict(whole=summary(one), chunks=summary([t for t, _ in alone]), chunks_log=alone[len(alone) // 2][1], ratios={})
    got = {r: [] for r in (0.25, 0.5, 1, 2, 4)}
    for _ in range(reps):
        for r in got:
            got[r].append(fill(p, rate=r * n * m.kv_bytes / c))
    for r, runs in got.items():
        runs.sort(key=lambda z: z[0])
        out["ratios"][r] = dict(load_alone=c / r, rates_add=c / (1 + r), seconds=summary([t for t, _ in runs]), log=runs[len(runs) // 2][1])
    os.remove(p.path)
    return out


name = os.path.join(here, "results-small.json" if args.small else "results.json")
res = json.load(open(name)) if os.path.exists(name) else {}
res["machine"] = dict(cpu=next(l.split(":")[1].strip() for l in open("/proc/cpuinfo") if "model name" in l), kernel=platform.release(), torch=torch.__version__, numpy=np.__version__)
if args.only != "race":
    res["disk"] = disk()
if args.only != "disk":
    res["race"] = race()
with open(name, "w") as f:
    json.dump(res, f, indent=1)

show = lambda v, by=1: f"{v['median'] / by:.2f} ({v['low'] / by:.2f} to {v['high'] / by:.2f})"
for s, v in res.get("disk", {}).get("bytes_per_s", {}).items():
    print("disk", int(s) >> 10, "KiB", show(v, 1e6), "MB/s")
if "race" in res:
    print("whole", show(res["race"]["whole"]), "chunks", show(res["race"]["chunks"]))
    for k, v in res["race"]["ratios"].items():
        print("race", k, f"load alone {v['load_alone']:.2f}, rates add {v['rates_add']:.2f}, both", show(v["seconds"]))
