#!/usr/bin/env python3
"""Run bench.c in pods under runc and gVisor and collect its JSON lines.

  python3 syscalls.py OUT.jsonl [--runs 3]

Each run starts one fresh pod per runtime (image lab.local/p8-bench:v1, an
emptyDir volume at /vol), waits for it to finish, and appends every line of
its output with the runtime and run number added. Each run holds an exclusive
flock on /tmp/k8s-bench.lock. The runtime order alternates between runs.
"""
import argparse
import fcntl
import json
import time

import kapi

NS = "p8"


def run_pod(runtime, run):
    name = f"bench-{runtime}-{run}"
    body = kapi.pod_spec(name, runtime, "lab.local/p8-bench:v1", ["/bin/bench", "/tmp", "/vol"],
                         labels={"exp": "syscalls"}, volume=True, restart="Never")
    kapi.create_pod(NS, body)
    t0 = time.time()
    while True:
        p = kapi.get_pod(NS, name)
        ph = p.get("status", {}).get("phase")
        if ph in ("Succeeded", "Failed"):
            break
        if time.time() - t0 > 600:
            raise TimeoutError(name)
        time.sleep(1)
    out = kapi.logs(NS, name)
    kapi.delete_pod(NS, name)
    kapi.wait_gone(NS, name)
    if ph != "Succeeded":
        raise RuntimeError(f"{name} {ph}: {out}")
    return [dict(json.loads(l), runtime=runtime, run=run) for l in out.splitlines() if l.startswith("{")]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--runs", type=int, default=3)
    a = ap.parse_args()
    with open(a.out, "a") as f:
        for run in range(a.runs):
            order = ["runc", "gvisor"] if run % 2 == 0 else ["gvisor", "runc"]
            with open("/tmp/k8s-bench.lock", "w") as lk:
                fcntl.flock(lk, fcntl.LOCK_EX)
                for rt in order:
                    rows = run_pod(rt, run)
                    for r in rows:
                        f.write(json.dumps(r) + "\n")
                    f.flush()
                    print(rt, run, len(rows), "rows", flush=True)


if __name__ == "__main__":
    main()
