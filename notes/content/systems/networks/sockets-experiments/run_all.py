"""Runs every experiment, each in a fresh network namespace, into raw/.

    gcc -O2 -o /tmp/r8-sockets-latency latency.c
    flock /tmp/locks/bench.lock taskset -c 2,3 python3 run_all.py /tmp/r8-sockets-latency

Run as root (for unshare -n). About three minutes.
"""

import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, "raw")
RUNS = 5
BACKLOGS = (0, 1, 2, 4, 8)


def ns(cmd, out):
    with open(os.path.join(RAW, out), "w") as f:
        subprocess.run(["unshare", "-n"] + cmd, stdout=f, check=True, cwd=HERE)


def main():
    latency = sys.argv[1]
    os.makedirs(RAW, exist_ok=True)
    for r in range(1, RUNS + 1):
        ns(["python3", "lifecycle.py", str(r)], f"lifecycle-r{r}.json")
        ns(["python3", "semantics.py"], f"semantics-r{r}.json")
        ns(["python3", "-c", f"import nsutil,subprocess,sys; nsutil.lo_up(); "
            f"sys.exit(subprocess.call(['{latency}', '5000']))"], f"latency-r{r}.tsv")
        for b in BACKLOGS:
            ns(["python3", "overflow.py", str(b), str(r)], f"overflow-b{b}-r{r}.json")
        print("run", r, "done", flush=True)


if __name__ == "__main__":
    main()
