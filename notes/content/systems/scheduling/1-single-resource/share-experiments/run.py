"""Run pairs of CPU-bound spinners on one CPU under different nice values.

Process A runs at nice 0 and process B at nice d. With --sessions same both
start in the runner's session (one autogroup); with --sessions separate each
is started with setsid, so each gets its own autogroup.

Usage (as one timing-sensitive job):
  flock /tmp/locks/bench.lock taskset -c 2,3 python3 run.py --spin ./spin \
      --cpu 3 --reps 5 --ms 4000 --raw raw/
"""
import argparse, json, os, subprocess, time

CONFIGS = [("same", d) for d in (0, 1, 2, 3, 5, 10, 19)] + [("separate", d) for d in (0, 10, 19)]

def steal(cpu):
    for line in open("/proc/stat"):
        if line.startswith(f"cpu{cpu} "):
            return int(line.split()[8])

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spin", required=True)
    ap.add_argument("--cpu", type=int, default=3)
    ap.add_argument("--reps", type=int, default=5)
    ap.add_argument("--ms", type=int, default=4000)
    ap.add_argument("--raw", required=True)
    ap.add_argument("--configs", default="all")
    a = ap.parse_args()
    os.makedirs(a.raw, exist_ok=True)
    cfgs = CONFIGS if a.configs == "all" else [c for c in CONFIGS if f"{c[0]}:{c[1]}" in a.configs.split(",")]
    index = []
    for rep in range(a.reps):
        for sess, d in cfgs:
            start = time.clock_gettime_ns(time.CLOCK_MONOTONIC) + 300_000_000
            procs = []
            outs = []
            for name, nice in (("A", 0), ("B", d)):
                out = os.path.join(a.raw, f"{sess}_d{d}_r{rep}_{name}.txt")
                cmd = ["nice", "-n", str(nice), "taskset", "-c", str(a.cpu), a.spin, str(start), str(a.ms), out]
                if sess == "separate":
                    cmd = ["setsid", "-w"] + cmd
                procs.append(subprocess.Popen(cmd))
                outs.append(out)
            s0 = steal(a.cpu)
            for p in procs:
                p.wait()
            s1 = steal(a.cpu)
            index.append({"sessions": sess, "nice_b": d, "rep": rep, "ms": a.ms,
                          "a": outs[0], "b": outs[1], "steal_ticks": s1 - s0})
            time.sleep(0.2)
    with open(os.path.join(a.raw, "index.json"), "w") as f:
        json.dump(index, f, indent=1)

if __name__ == "__main__":
    main()
