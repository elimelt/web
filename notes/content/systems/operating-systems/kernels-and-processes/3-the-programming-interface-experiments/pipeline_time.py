"""Wall time of `sh -c 'ls /etc | wc -l'`, with and without strace attached
the way record_trace.sh attaches it, to show how much strace slows the run.

  flock /tmp/locks/bench.lock taskset -c 2,3 python3 pipeline_time.py 5 100 > pipeline_time.jsonl

One JSON line per mode and repetition: median and quartiles of N runs, in ms.
"""
import json
import statistics
import subprocess
import sys
import time

CMD = ["/bin/sh", "-c", "ls /etc | wc -l"]
STRACE = ["strace", "-f", "-ttt", "-y", "-s", "24", "-o", "/dev/null", "-e",
          "trace=execve,clone,clone3,fork,vfork,pipe,pipe2,dup,dup2,dup3,openat,open,close,read,write,wait4,waitid,exit_group,exit"]


def once(argv):
    t = time.perf_counter()
    subprocess.run(argv, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    return (time.perf_counter() - t) * 1e3


def main(reps, n):
    for r in range(reps):
        for mode, argv in (("plain", CMD), ("strace", STRACE + CMD)):
            once(argv)
            xs = sorted(once(argv) for _ in range(n))
            q = statistics.quantiles(xs, n=4)
            print(json.dumps({"rep": r, "mode": mode, "n": n, "median_ms": round(statistics.median(xs), 3), "q1_ms": round(q[0], 3), "q3_ms": round(q[2], 3)}), flush=True)


if __name__ == "__main__":
    main(int(sys.argv[1]), int(sys.argv[2]))
