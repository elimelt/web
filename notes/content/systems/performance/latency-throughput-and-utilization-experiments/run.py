"""Drive server.c and client.c through the load sweep and the overload run.

One invocation runs one chunk: a service distribution and a seed, every load
in a shuffled order, or the overload schedule. Each run starts a fresh server
pinned to one core and a client pinned to another, and keeps the client's
per-request CSV and the server's summary line.

Build the binaries, then run each chunk under the shared benchmark lock:
    cc -O2 -o server server.c -lm && cc -O2 -o client client.c -lm
    flock /tmp/locks/bench.lock python3 run.py --bin . --raw raw --dist exp --seed 1
    flock /tmp/locks/bench.lock python3 run.py --bin . --raw raw --overload --seed 1
The sweep ran three chunks of about 9 minutes, one per seed 1, 2, 3, each
running --dist exp, const and bimodal and then --overload under one lock.
A fourth chunk ran --long with seeds 1, 2, 3.
"""

import argparse
import json
import os
import random
import subprocess
import time

LOADS = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.85, 0.9, 0.95]
MEAN_US = 1000  # mean service time: 1 ms, so capacity is 1000 requests/s
PORT = 8702
SERVER_CPU, CLIENT_CPU = "3", "2"
# Both run at nice -20 so that unpinned tasks woken on these cores rarely
# preempt the server mid-request (without it, 1 to 7% of wall time was lost
# to such preemptions; summarize.py reports what remains).
NICE = ["nice", "-n", "-20"]


def run_one(bin_dir, raw, name, dist, seed, phases):
    server = subprocess.Popen(
        [*NICE, "taskset", "-c", SERVER_CPU, f"{bin_dir}/server", str(PORT), dist, str(MEAN_US), str(seed)],
        stdout=subprocess.PIPE, text=True)
    assert server.stdout.readline().strip() == "ready"
    csv = os.path.join(raw, name + ".csv")
    subprocess.run(
        [*NICE, "taskset", "-c", CLIENT_CPU, f"{bin_dir}/client", str(PORT), str(seed * 7919 + 13), csv,
         *[f"{rate}:{secs}" for rate, secs in phases]], check=True)
    summary = json.loads(server.stdout.readline())
    server.wait()
    summary.update(name=name, dist=dist, seed=seed, phases=phases, mean_us=MEAN_US)
    with open(os.path.join(raw, name + ".json"), "w") as f:
        json.dump(summary, f)
    print(name, summary, flush=True)
    time.sleep(0.3)  # let the port's TIME_WAIT state clear


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--bin", required=True)
    ap.add_argument("--raw", required=True)
    ap.add_argument("--dist", choices=["const", "exp", "bimodal"])
    ap.add_argument("--seed", type=int, required=True)
    ap.add_argument("--overload", action="store_true")
    ap.add_argument("--long", action="store_true", help="one 92 s run, exponential service at load 0.9")
    ap.add_argument("--loads", help="comma-separated subset of loads (testing)")
    a = ap.parse_args()
    os.makedirs(a.raw, exist_ok=True)
    if a.overload:
        # Half load for 3 s, 1.2x capacity for 4 s, half load for 8 s.
        phases = [(500, 3), (1200, 4), (500, 8)]
        run_one(a.bin, a.raw, f"overload_const_s{a.seed}", "const", a.seed, phases)
        return
    if a.long:
        run_one(a.bin, a.raw, f"long_exp_r0.90_s{a.seed}", "exp", a.seed * 1000 + 990, [(900, 92)])
        return
    loads = [float(v) for v in a.loads.split(",")] if a.loads else LOADS[:]
    random.Random(a.seed).shuffle(loads)
    for rho in loads:
        rate = rho * 1e6 / MEAN_US
        secs = 20 if rho < 0.45 else 12  # 2 s of each run is discarded as warm-up
        run_one(a.bin, a.raw, f"{a.dist}_r{rho:.2f}_s{a.seed}", a.dist, a.seed * 1000 + int(rho * 100),
                [(rate, secs)])


if __name__ == "__main__":
    main()
