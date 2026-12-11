#!/usr/bin/env python3
"""Wakeup latency of a SCHED_FIFO probe on CPU 3 while a SCHED_OTHER hog runs
one operation in a loop on the same CPU. Run setup.sh first.

usage: python3 run.py OUTDIR [SECONDS] [REPS]
Writes OUTDIR/<case>-r<k>.lat (uint32 ns per wakeup), .op (uint32 ns per hog
operation) and OUTDIR/runs.json (steal time and settings per run)."""
import json, os, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
CASES = [
    ("idle", None, 0), ("spin", "spin", 2_000_000), ("getpid", "getpid", 1000),
    ("zero", "zero", 64 << 20), ("munmap", "munmap", 256 << 20),
    ("fork", "fork", 1 << 30), ("falloc", "falloc", 1 << 30), ("mlock", "mlock", 1 << 30),
] + [(f"pvread-{s >> 10}k", "pvread", s) for s in
     (16 << 10, 64 << 10, 256 << 10, 1 << 20, 2 << 20, 4 << 20, 16 << 20)]

def steal(cpu=3):
    for line in open("/proc/stat"):
        if line.startswith(f"cpu{cpu} "):
            return int(line.split()[8])  # USER_HZ ticks

def inrt(cmd):
    return subprocess.Popen(["sh", "-c", f"echo $$ > /sys/fs/cgroup/cpuset/rt/tasks; exec {cmd}"])

def main():
    out = sys.argv[1]; secs = float(sys.argv[2]) if len(sys.argv) > 2 else 10; reps = int(sys.argv[3]) if len(sys.argv) > 3 else 3
    os.makedirs(out, exist_ok=True)
    lat, hog = os.path.join(HERE, "lat"), os.path.join(HERE, "hog")
    meta = []
    for r in range(reps):
        for name, mode, size in CASES:
            base = os.path.join(out, f"{name}-r{r}")
            h = None
            if mode:
                h = inrt(f"{hog} 3 {mode} {size} {base}.op"); time.sleep(1.0)
            s0, t0 = steal(), time.time()
            inrt(f"{lat} 3 80 {secs} {base}.lat").wait()
            s1 = steal()
            if h: h.terminate(); h.wait()
            meta.append(dict(case=name, mode=mode, size=size, rep=r, seconds=secs,
                             steal_ms=(s1 - s0) * 1000 / os.sysconf("SC_CLK_TCK"), wall=time.time() - t0))
            print(meta[-1], flush=True)
    json.dump(meta, open(os.path.join(out, "runs.json"), "w"), indent=1)

if __name__ == "__main__":
    main()
