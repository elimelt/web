"""Runs the loopback load-balancing experiments: 8 backends, 1 balancer, 1 load generator.

  go build -o lbbench .
  flock /tmp/claude-0/locks/bench.lock taskset -c 2,3 python3 run.py --suite base  > results-base.jsonl
  flock /tmp/claude-0/locks/bench.lock taskset -c 2,3 python3 run.py --suite stale > results-stale.jsonl

Each line of output is one run's JSON summary from `lbbench loadgen`.

The machine is shared, so a run is rejected and repeated (up to 4 attempts) when
the load generator fell behind its schedule: p99 send lag above 3 ms. Rejected
attempts are reported on stderr. `--redo FILE` re-runs only the runs in FILE
that fail that test and prints the whole file with them replaced.
"""
import argparse, json, os, subprocess, sys, time

ap = argparse.ArgumentParser()
ap.add_argument("--suite", choices=["base", "stale", "smoke", "redo"], required=True)
ap.add_argument("--redo", help="JSONL file whose rejected runs to repeat (with --suite redo)")
ap.add_argument("--max-lag-ms", type=float, default=3.0)
ap.add_argument("--bin", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "lbbench"))
ap.add_argument("--reps", type=int, default=3)
ap.add_argument("--dur", default="20s")
ap.add_argument("--rate", type=float, default=1400)  # 8 backends x 4 ms requested mean service -> nominal load 0.7, ~0.8 delivered (sleep overshoot)
args = ap.parse_args()
env = dict(os.environ, GOMAXPROCS="2")

def start(cmd):
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, text=True, env=env)
    line = p.stdout.readline().split()
    assert line[0] == "ADDR", line
    return p, line[1]

def run(policy, dist, seed, poll="10ms", emit=True):
    for attempt in range(4):
        r = once(policy, dist, seed, poll)
        if r["LagP99Ms"] <= args.max_lag_ms:
            break
        print(f"rejected: {policy} {dist} seed {seed} poll {poll}: lag p99 {r['LagP99Ms']:.1f} ms", file=sys.stderr, flush=True)
    r["Attempts"] = attempt + 1
    if emit:
        print(json.dumps(r), flush=True)
    return r

def once(policy, dist, seed, poll):
    procs, addrs = [], []
    try:
        for _ in range(8):
            p, a = start([args.bin, "backend"]); procs.append(p); addrs.append(a)
        p, lb = start([args.bin, "balancer", "-backends", ",".join(addrs), "-policy", policy,
                       "-poll", poll, "-seed", str(seed)])
        procs.append(p)
        time.sleep(0.3)
        out = subprocess.run([args.bin, "loadgen", "-target", "http://" + lb, "-rate", str(args.rate),
                              "-dur", args.dur, "-dist", dist, "-policy", policy, "-seed", str(seed)],
                             capture_output=True, text=True, env=env, check=True).stdout
        r = json.loads(out)
        r["Poll"] = poll if "polled" in policy else None
        return r
    finally:
        for p in procs:
            p.kill(); p.wait()

if args.suite == "redo":
    for line in open(args.redo):
        r = json.loads(line)
        if r["LagP99Ms"] > args.max_lag_ms:
            r = run(r["Policy"], r["Dist"], r["Seed"], r["Poll"] or "10ms", emit=False)
        print(json.dumps(r), flush=True)
elif args.suite == "smoke":
    run("p2c", "exp", 1)
elif args.suite == "base":
    for seed in range(1, args.reps + 1):  # seed outermost: drift in the shared VM spreads over all policies
        for dist in ["exp", "bimodal"]:
            for policy in ["random", "rr", "leastconn", "p2c"]:
                run(policy, dist, seed)
elif args.suite == "stale":
    for seed in range(1, args.reps + 1):
        run("leastconn", "exp", seed)
        for poll in ["4ms", "20ms", "100ms"]:
            for policy in ["jsq-polled", "p2c-polled", "jsq-polled-local"]:
                run(policy, "exp", seed, poll)
