#!/usr/bin/env python3
"""Pod startup latency through the kubelet, runc against gVisor.

  python3 startup.py OUT.jsonl [--n 10] [--runs 3] [--mode seq|burst] [--no-token]

--no-token sets automountServiceAccountToken: false, so the pod has no
projected token volume and the kubelet does not wait for a volume mount.

seq:   one pod at a time; each pod is created, watched until Ready, deleted,
       and the next pod starts after the previous one is gone.
burst: n pods created back to back, watched until all are Ready.

For every pod it records, relative to the moment before the POST: when the
watch first showed it scheduled (spec.nodeName), Running (status.phase) and
Ready (condition). Wall-clock times are kept so that parse_containerd.py can
attach the CRI calls (RunPodSandbox, CreateContainer, StartContainer) from the
containerd log. Each run holds an exclusive flock on /tmp/k8s-bench.lock.
"""
import argparse
import fcntl
import json
import time

import kapi

NS = "p8"
IMAGE = "lab.local/tools:v1"
CMD = ["/bin/tools", "sleep", "3600"]


def watch_until_ready(names, rv, t0s, rec):
    pending = set(names)
    for mono, wall, typ, pod in kapi.watch_pods(NS, rv, label="exp%3Dstartup"):
        n = pod["metadata"]["name"]
        if n not in pending:
            continue
        r = rec[n]
        r.setdefault("uid", pod["metadata"]["uid"])
        if pod["spec"].get("nodeName") and "scheduled" not in r:
            r["scheduled"] = mono - t0s[n]
        if pod.get("status", {}).get("phase") == "Running" and "running" not in r:
            r["running"] = mono - t0s[n]
        if kapi.ready(pod):
            r["ready"] = mono - t0s[n]
            pending.discard(n)
            if not pending:
                return


def one_batch(runtime, names, out, run, mode, token=True):
    rec, t0s = {}, {}
    rv = None
    for n in names:
        body = kapi.pod_spec(n, runtime, IMAGE, CMD, labels={"exp": "startup"})
        if not token:
            body["spec"]["automountServiceAccountToken"] = False
        t0 = time.monotonic()
        w0 = time.time()
        resp = kapi.create_pod(NS, body)
        t0s[n] = t0
        rec[n] = {"pod": n, "runtime": runtime, "run": run, "mode": mode, "post_wall": w0,
                  "post": time.monotonic() - t0, "uid": resp["metadata"]["uid"], "token": token,
                  "volumes": [v["name"] for v in resp["spec"].get("volumes", [])]}
        rv = rv or resp["metadata"]["resourceVersion"]
    # start the watch from the first POST's resourceVersion: no event is missed
    watch_until_ready(names, rv, t0s, rec)
    for n in names:
        out.write(json.dumps(rec[n]) + "\n")
    out.flush()
    for n in names:
        kapi.delete_pod(NS, n)
    for n in names:
        kapi.wait_gone(NS, n)
    return rec


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--n", type=int, default=10)
    ap.add_argument("--runs", type=int, default=3)
    ap.add_argument("--mode", default="seq", choices=["seq", "burst"])
    ap.add_argument("--no-token", action="store_true")
    a = ap.parse_args()
    runtimes = ["runc", "gvisor"]
    tok = not a.no_token
    with open(a.out, "a") as out:
        for run in range(a.runs):
            order = runtimes if run % 2 == 0 else runtimes[::-1]
            with open("/tmp/k8s-bench.lock", "w") as lk:
                fcntl.flock(lk, fcntl.LOCK_EX)
                for rt in order:
                    # one warm-up pod per runtime, not recorded
                    one_batch(rt, [f"warm-{rt}-{run}"], open("/dev/null", "w"), run, "warmup", tok)
                    if a.mode == "seq":
                        for i in range(a.n):
                            r = one_batch(rt, [f"s-{rt}-{run}-{i}"], out, run, a.mode, tok)
                            print(rt, run, i, round(list(r.values())[0]["ready"] * 1000, 1), "ms", flush=True)
                            time.sleep(0.5)
                    else:
                        names = [f"b-{rt}-{run}-{i}" for i in range(a.n)]
                        r = one_batch(rt, names, out, run, a.mode, tok)
                        print(rt, run, "all ready", round(max(v["ready"] for v in r.values()) * 1000, 1), "ms", flush=True)
                        time.sleep(2)


if __name__ == "__main__":
    main()
