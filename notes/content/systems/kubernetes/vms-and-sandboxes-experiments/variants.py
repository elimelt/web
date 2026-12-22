#!/usr/bin/env python3
"""bench.c outside Kubernetes: on the host, and under `runsc do` with other
gVisor platforms and with directfs off, which the cluster's single runsc
handler cannot show.

  python3 variants.py BENCH_BINARY SMALL_FILE OUT.jsonl [--runs 3]

Variants:
  host             the binary run directly (no sandbox)
  sigsys           bench --sigsys on the host: in-process SECCOMP_RET_TRAP cost
  systrap          runsc --platform=systrap do (directfs on, the default)
  systrap-nodirectfs  runsc --platform=systrap --directfs=false do
  ptrace           runsc --platform=ptrace do
Each run holds an exclusive flock on /tmp/k8s-bench.lock.
"""
import argparse
import fcntl
import json
import os
import subprocess
import tempfile

RUNSC = "/opt/k8s/bin/runsc"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("bench")
    ap.add_argument("small")
    ap.add_argument("out")
    ap.add_argument("--runs", type=int, default=3)
    a = ap.parse_args()
    bench, small = os.path.abspath(a.bench), os.path.abspath(a.small)
    root = tempfile.mkdtemp(prefix="runsc-root-")
    vol = tempfile.mkdtemp(prefix="vol-", dir=os.path.dirname(small))
    env = ["env", f"BENCH_IMAGE_FILE={small}"]
    args = [bench, "/tmp", vol]
    sargs = [bench, "/tmp", "/vol"]  # inside runsc do, vol is bind-mounted at /vol (a gofer mount)
    # --force-overlay=false makes /vol a plain gofer bind mount (cache=remote_revalidating,
    # directfs), as a pod's emptyDir is; it also leaves the host root writable, so the
    # rootfs operations of this variant write host /tmp and are not reported.
    do = ["do", "--force-overlay=false", "--cwd", "/", "--volume", f"{vol}:/vol"]
    variants = {
        "host": env + args,
        "sigsys": [bench, "--sigsys"],
        "systrap": [RUNSC, f"--root={root}", "--platform=systrap", "--network=none"] + do + env + sargs,
        "systrap-nodirectfs": [RUNSC, f"--root={root}", "--platform=systrap", "--directfs=false", "--network=none"] + do + env + sargs,
        "ptrace": [RUNSC, f"--root={root}", "--platform=ptrace", "--network=none"] + do + env + sargs,
    }
    with open(a.out, "a") as f:
        for run in range(a.runs):
            with open("/tmp/k8s-bench.lock", "w") as lk:
                fcntl.flock(lk, fcntl.LOCK_EX)
                names = list(variants) if run % 2 == 0 else list(variants)[::-1]
                for v in names:
                    p = subprocess.run(variants[v], capture_output=True, text=True, timeout=900)
                    rows = [json.loads(l) for l in p.stdout.splitlines() if l.startswith("{")]
                    if p.returncode != 0 or not rows:
                        raise RuntimeError(f"{v}: {p.returncode} {p.stderr[-2000:]}")
                    for r in rows:
                        f.write(json.dumps(dict(r, runtime=v, run=run)) + "\n")
                    f.flush()
                    print(v, run, len(rows), flush=True)


if __name__ == "__main__":
    main()
