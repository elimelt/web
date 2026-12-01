"""Runs ws.c's two schedulers and the sequential baseline, interleaved, and
prints one JSON line per run. Summarize with summarize.py.

  gcc -O2 -pthread -o ws ws.c
  flock /tmp/claude-0/locks/bench.lock taskset -c 2,3 python3 bench.py ./ws 5 > bench-raw.jsonl

The first rows check whether the two CPUs run independently: a serial run
alone on CPU 2, then two serial runs at once on CPUs 2 and 3.
"""
import json
import subprocess
import sys

binary = sys.argv[1]
reps = int(sys.argv[2]) if len(sys.argv) > 2 else 5


def run(args, cpu=None):
    cmd = (["taskset", "-c", str(cpu)] if cpu is not None else []) + [binary] + [str(a) for a in args]
    return json.loads(subprocess.run(cmd, capture_output=True, text=True, check=True).stdout)


for rep in range(3):
    alone = run(["seq", "fib", 1, 40, 0], cpu=2)
    alone["check"] = "alone"
    print(json.dumps(alone), flush=True)
    procs = [subprocess.Popen(["taskset", "-c", str(c), binary, "seq", "fib", "1", "40", "0"], stdout=subprocess.PIPE, text=True) for c in (2, 3)]
    for p in procs:
        row = json.loads(p.communicate()[0])
        row["check"] = "pair"
        print(json.dumps(row), flush=True)

configs = [("seq", "fib", 1, 42, 0), ("seq", "skew", 1, 1_000_000_000, 0)]
for mode in ["ws", "central"]:
    for w in [1, 2]:
        configs.append((mode, "fib", w, 32, 2))  # every call with n >= 2 is a task
        for cutoff in [16, 24]:
            configs.append((mode, "fib", w, 42, cutoff))
        for grain in [4096, 65536]:
            configs.append((mode, "skew", w, 1_000_000_000, grain))
configs.append(("seq", "fib", 1, 32, 0))

for rep in range(reps):
    for mode, wl, w, n, c in configs:
        row = run([mode, wl, w, n, c])
        row["rep"] = rep
        print(json.dumps(row), flush=True)
