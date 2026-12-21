#!/usr/bin/env python3
"""Memory per idle pod under runc and gVisor.

  python3 memory.py OUT.jsonl [--k 1 8] [--runs 3]

Starts K idle pods (lab.local/tools:v1, `tools sleep`) of one runtime, waits
until all are Ready and 5 s more, then for every pod finds the processes in its
memory cgroup, walks up to their containerd shim, and takes the shim and all of
its descendants. For each process it reads Rss and Pss (with the anon, file and
shmem split) from /proc/PID/smaps_rollup and classifies it by role. It also
reads the pod cgroup's memory.usage_in_bytes and memory.stat. Each run holds
the flock on /tmp/k8s-bench.lock so that its pod churn does not disturb other
measurements on the node. PSS divides each
shared page among the processes that map it, so with K sandboxes the
gVisor binary's text is charged 1/K to each.
"""
import argparse
import fcntl
import json
import os
import time

import kapi

NS = "p8"
CG = "/sys/fs/cgroup/memory/kubepods/besteffort"


def ppid(pid):
    with open(f"/proc/{pid}/stat") as f:
        return int(f.read().rsplit(")", 1)[1].split()[1])


def cmd(pid):
    with open(f"/proc/{pid}/cmdline", "rb") as f:
        return f.read().replace(b"\0", b" ").decode(errors="replace").strip()


def comm(pid):
    with open(f"/proc/{pid}/comm") as f:
        return f.read().strip()


def role(pid):
    c, k = cmd(pid), comm(pid)
    if "containerd-shim" in c:
        return "shim"
    if c.startswith("runsc-sandbox"):
        return "sentry"
    if k == "gvisor_sentry":
        return "systrap-stub"
    if c.startswith("runsc-gofer"):
        return "gofer"
    if c.startswith("runsc-fd-parking") or k.startswith("runsc-fd-parkin"):
        return "fd-parking"
    if c.startswith("runsc ") and " wait " in c:
        return "runsc-wait"
    if c.startswith("/pause") or k == "pause":
        return "pause"
    if "tools" in c:
        return "app"
    return "other:" + k


def smaps(pid):
    out = {}
    with open(f"/proc/{pid}/smaps_rollup") as f:
        for line in f:
            parts = line.split()
            if parts[0].rstrip(":") in ("Rss", "Pss", "Pss_Anon", "Pss_File", "Pss_Shmem"):
                out[parts[0].rstrip(":")] = int(parts[1])
    return out


def children_map():
    m = {}
    for d in os.listdir("/proc"):
        if d.isdigit():
            try:
                m.setdefault(ppid(int(d)), []).append(int(d))
            except (FileNotFoundError, ProcessLookupError, IndexError):
                pass
    return m


def pod_procs(uid, kids):
    path = f"{CG}/pod{uid}"
    pids = set()
    for dp, _, files in os.walk(path):
        if "cgroup.procs" in files:
            pids |= {int(x) for x in open(os.path.join(dp, "cgroup.procs")).read().split()}
    shims = set()
    for p in pids:
        q = p
        while q > 1:
            if "containerd-shim" in cmd(q):
                shims.add(q)
                break
            q = ppid(q)
    procs, stack = set(shims), list(shims)
    while stack:
        q = stack.pop()
        for c in kids.get(q, []):
            if c not in procs:
                procs.add(c)
                stack.append(c)
    stat = {}
    for line in open(f"{path}/memory.stat"):
        k, v = line.split()
        if k in ("rss", "cache", "mapped_file", "shmem", "total_rss", "total_cache", "total_shmem"):
            stat[k] = int(v)
    usage = int(open(f"{path}/memory.usage_in_bytes").read())
    return procs, pids, usage, stat


def measure(runtime, k, run, out):
    names = [f"m-{runtime}-{k}-{run}-{i}" for i in range(k)]
    for n in names:
        kapi.create_pod(NS, kapi.pod_spec(n, runtime, "lab.local/tools:v1", ["/bin/tools", "sleep", "3600"], labels={"exp": "memory"}))
    t0 = time.time()
    while not all(kapi.ready(kapi.get_pod(NS, n)) for n in names):
        if time.time() - t0 > 180:
            raise TimeoutError
        time.sleep(0.5)
    time.sleep(5)
    kids = children_map()
    for n in names:
        uid = kapi.get_pod(NS, n)["metadata"]["uid"]
        procs, incg, usage, stat = pod_procs(uid, kids)
        rows = []
        for p in sorted(procs):
            try:
                rows.append(dict(pid=p, role=role(p), in_pod_cgroup=p in incg, **smaps(p)))
            except FileNotFoundError:
                pass
        out.write(json.dumps({"runtime": runtime, "k": k, "run": run, "pod": n, "cgroup_usage": usage,
                              "cgroup_stat": stat, "procs": rows}) + "\n")
    out.flush()
    for n in names:
        kapi.delete_pod(NS, n)
    for n in names:
        kapi.wait_gone(NS, n)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--k", type=int, nargs="+", default=[1, 8])
    ap.add_argument("--runs", type=int, default=3)
    a = ap.parse_args()
    with open(a.out, "a") as out:
        for run in range(a.runs):
          # not a timing measurement, but pod churn would disturb other agents' timings
          with open("/tmp/k8s-bench.lock", "w") as lk:
            fcntl.flock(lk, fcntl.LOCK_EX)
            for k in a.k:
                for rt in (["runc", "gvisor"] if run % 2 == 0 else ["gvisor", "runc"]):
                    measure(rt, k, run, out)
                    print(rt, k, run, flush=True)
                    time.sleep(2)


if __name__ == "__main__":
    main()
