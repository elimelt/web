#!/usr/bin/env python3
"""What a CPU request buys, alone and in a fight.
Two cgroups get the CPU shares the kubelet gives pods that request 250m and 500m.
Each runs one busy loop per CPU. First both run, then only the first.
Needs root and a cgroup v1 cpu controller; removes its cgroups at the end."""
import json, os, subprocess, sys, time

ROOT = "/sys/fs/cgroup/cpu"
SECONDS = float(os.environ.get("SECONDS_EACH", 5))
PODS = {"rc-250m": 256, "rc-500m": 512}
SPIN = "import os\nopen('%s/tasks','w').write(str(os.getpid()))\nwhile 1: pass"


def used(procs):
    """CPU seconds used so far by a list of processes."""
    total = 0
    for p in procs:
        f = open(f"/proc/{p.pid}/stat").read().rsplit(")", 1)[1].split()
        total += int(f[11]) + int(f[12])
    return total / os.sysconf("SC_CLK_TCK")


def run(names):
    procs = {n: [subprocess.Popen([sys.executable, "-c", SPIN % f"{ROOT}/{n}"]) for _ in range(os.cpu_count())] for n in names}
    try:
        time.sleep(1)
        t0, before = time.monotonic(), {n: used(procs[n]) for n in names}
        time.sleep(SECONDS)
        wall = time.monotonic() - t0
        return {n: round((used(procs[n]) - before[n]) / wall, 3) for n in names}
    finally:
        for p in sum(procs.values(), []):
            p.kill()
            p.wait()


try:
    for name, shares in PODS.items():
        os.makedirs(f"{ROOT}/{name}", exist_ok=True)
        open(f"{ROOT}/{name}/cpu.shares", "w").write(str(shares))
    for rep in range(3):
        print(json.dumps({"rep": rep, "both": run(list(PODS)), "alone": run(["rc-250m"])}), flush=True)
finally:
    for name in PODS:
        try:
            os.rmdir(f"{ROOT}/{name}")
        except OSError:
            pass
