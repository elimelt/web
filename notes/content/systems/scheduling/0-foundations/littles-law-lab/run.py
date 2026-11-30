#!/usr/bin/env python3
"""Sweeps for the Little's law note.

Each run starts a fresh server pinned to one core and a load generator pinned
to another (GOMAXPROCS=1 for both), measures one window after a warm-up, kills
the server, and appends one JSON line to --out. The note's data came from, run
from this directory under the shared benchmark lock:

  go build -o bin/server ./server && go build -o bin/loadgen ./loadgen
  python3 run.py --mode closed --ns 1,2,3,4,5,6,8,10,12,16,20,24 --io-workers 2 --reps 3 --out data/closed-m2.jsonl
  python3 run.py --mode open --rates 100,200,300,350,375,425 --io-workers 2 --reps 3 --out data/open-m2.jsonl
  python3 run.py --mode closed --ns 1,2,3,4,6,8,10,12,16,20,24 --io-workers 4 --reps 3 --out data/closed-m4.jsonl
  python3 summarize.py data/closed-m2.jsonl data/open-m2.jsonl data/closed-m4.jsonl data/closed-m2-noyield.jsonl

--server-cpu and --client-cpu choose the cores (the note's runs used 3 and 2).
"""
import argparse, json, os, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", required=True, choices=["open", "closed"])
    ap.add_argument("--ns", default="1,2,4,8")
    ap.add_argument("--rates", default="100,200,300")
    ap.add_argument("--io-workers", type=int, default=2)
    ap.add_argument("--cpu-rounds", type=float, default=27400)
    ap.add_argument("--io-ms", type=float, default=5.0)
    ap.add_argument("--think-ms", type=float, default=10.0)
    ap.add_argument("--yield-every", type=int, default=500)
    ap.add_argument("--reps", type=int, default=3)
    ap.add_argument("--warmup", default="2s")
    ap.add_argument("--duration", default="6s")
    ap.add_argument("--server-cpu", default="3")
    ap.add_argument("--client-cpu", default="2")
    ap.add_argument("--port", type=int, default=39171)
    ap.add_argument("--bin", default=os.path.join(HERE, "bin"))
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    env = dict(os.environ, GOMAXPROCS="1")
    addr, stats = f"127.0.0.1:{a.port}", f"127.0.0.1:{a.port + 1}"
    points = a.ns.split(",") if a.mode == "closed" else a.rates.split(",")
    with open(a.out, "a") as f:
        for rep in range(1, a.reps + 1):
            for p in points:
                srv = subprocess.Popen(["taskset", "-c", a.server_cpu, os.path.join(a.bin, "server"), "-addr", addr,
                                        "-stats", stats, "-io-workers", str(a.io_workers), "-cpu-rounds", str(a.cpu_rounds),
                                        "-io-ms", str(a.io_ms), "-seed", str(rep), "-yield", str(a.yield_every)], env=env,
                                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                try:
                    time.sleep(0.6)
                    cmd = ["taskset", "-c", a.client_cpu, os.path.join(a.bin, "loadgen"), "-addr", addr, "-stats", stats,
                           "-mode", a.mode, "-warmup", a.warmup, "-duration", a.duration, "-seed", str(rep),
                           "-think-ms", str(a.think_ms)]
                    cmd += ["-n", p] if a.mode == "closed" else ["-rate", p]
                    out = subprocess.run(cmd, env=env, capture_output=True, text=True, check=True, timeout=120)
                finally:
                    srv.kill()
                    srv.wait()
                rec = json.loads(out.stdout)
                rec["rep"] = rep
                f.write(json.dumps(rec) + "\n")
                f.flush()
                c = rec["client"]
                print(a.mode, p, rep, f"X={c['X']:.1f} R={c['R_ms']:.2f}ms L={c['L']:.2f}", file=sys.stderr)


if __name__ == "__main__":
    main()
