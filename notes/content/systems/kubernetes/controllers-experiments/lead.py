#!/usr/bin/env python3
"""Leader-election failover on a Lease with the kube-controller-manager defaults.

Starts candidate a, waits until it leads, starts candidate b, waits, then stops a
(SIGKILL; SIGTERM without releasing the lease, which is what kube-controller-manager
does by default; or SIGTERM with ReleaseOnCancel) and measures the time until b
leads. Prints one JSON line per run.

    python3 lead.py ./ctlexp RUNS > lead.jsonl
"""
import json, os, signal, subprocess, sys, threading, time

X = sys.argv[1]
RUNS = int(sys.argv[2]) if len(sys.argv) > 2 else 3


def start(ident, release):
    args = [X, "lecand", "-id", ident, "-ns", "exp"] + (["-release"] if release else [])
    p = subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
    events = []
    def reader():
        for line in p.stdout:
            try:
                events.append(json.loads(line))
            except ValueError:
                pass
    threading.Thread(target=reader, daemon=True).start()
    return p, events


def wait_for(events, ev, timeout):
    t_end = time.time() + timeout
    while time.time() < t_end:
        for e in events:
            if e["event"] == ev:
                return e
        time.sleep(0.01)
    return None


for run in range(1, RUNS + 1):
    for mode in ("kill", "term", "term-release"):
        release = mode == "term-release"
        a, ea = start("a", release)
        if not wait_for(ea, "leading", 40):
            print(json.dumps({"exp": "lead", "mode": mode, "run": run, "error": "a never led"}))
            a.kill(); continue
        b, eb = start("b", release)
        time.sleep(7.3)  # b has observed a few renewals; not aligned with the 2 s retry period
        t_stop = time.time() * 1000
        a.send_signal(signal.SIGKILL if mode == "kill" else signal.SIGTERM)
        e = wait_for(eb, "leading", 40)
        res = {"exp": "lead", "mode": mode, "run": run}
        if e:
            res["failoverMs"] = round(e["unixMs"] - t_stop, 1)
        else:
            res["error"] = "b never led"
        print(json.dumps(res), flush=True)
        for p in (a, b):
            p.send_signal(signal.SIGTERM)
        for p in (a, b):
            try:
                p.wait(5)
            except subprocess.TimeoutExpired:
                p.kill()
        # let the lease expire before the next run so that a starts from a free lease
        subprocess.run(["/opt/k8s/bin/kubectl", "--kubeconfig", "/opt/k8s/cluster/cp3.kubeconfig", "-n", "exp",
                        "delete", "lease", "lecand", "--ignore-not-found"], capture_output=True)
        time.sleep(1)
