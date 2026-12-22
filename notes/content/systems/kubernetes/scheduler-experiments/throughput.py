"""Scheduler throughput and per-pod latency versus node count and percentageOfNodesToScore.

Runs the real kube-scheduler v1.38.0 against a private control plane (start-cp.sh 4, no
controller-manager) holding fake Node objects. For each run: delete all pods, create P identical
pending pods while no scheduler runs, start kube-scheduler with the run's configuration, wait until
every pod is bound, scrape the scheduler's /metrics, stop it and parse its -v=2 log.

Throughput is (P - 1) / (time of last bind - time of first bind), from the log timestamps of
"Successfully bound pod to node". Per-pod latency is the scheduler's own
scheduler_scheduling_algorithm_duration_seconds histogram (PreFilter through Score for one pod).

Usage: python3 throughput.py OUT.jsonl [--nodes 100,1000,5000] [--reps 3] [--pods 1000]
"""
import argparse
import fcntl
import json
import os
import re
import subprocess
import sys
import time
import urllib.request
import ssl

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kapi import Client  # noqa: E402

PORT = 6447            # cp4 API server
SCHED_PORT = 10659     # 10259 + 100 * 4
NS = "bench"
SCRATCH = os.environ.get("SCRATCH", "/home/claude/scratch/scheduler")
SCHED = "/opt/k8s/bin/kube-scheduler"
LOCK = "/tmp/k8s-bench.lock"

c = Client(PORT)


def node(i):
    name = f"node-{i:05d}"
    res = {"cpu": "32", "memory": "128Gi", "pods": "110", "ephemeral-storage": "500Gi"}
    return {
        "apiVersion": "v1", "kind": "Node",
        "metadata": {"name": name, "labels": {"kubernetes.io/hostname": name, "kubernetes.io/os": "linux",
                                              "topology.kubernetes.io/zone": f"zone-{i % 3}"}},
        "status": {"capacity": res, "allocatable": res,
                   "conditions": [{"type": "Ready", "status": "True", "reason": "KubeletReady",
                                   "lastHeartbeatTime": "2026-12-21T00:00:00Z",
                                   "lastTransitionTime": "2026-12-21T00:00:00Z"}]},
    }


def pod(i):
    return {
        "apiVersion": "v1", "kind": "Pod",
        "metadata": {"name": f"p-{i:05d}", "namespace": NS, "labels": {"app": "bench"}},
        "spec": {"automountServiceAccountToken": False,
                 "containers": [{"name": "c", "image": "lab.local/tools:v1",
                                 "resources": {"requests": {"cpu": "100m", "memory": "128Mi"}}}]},
    }


def ensure_nodes(n):
    have = {x["metadata"]["name"] for x in c.req("GET", "/api/v1/nodes")["items"]}
    todo = [node(i) for i in range(n) if f"node-{i:05d}" not in have]
    c.create_many("/api/v1/nodes", todo, workers=16)
    untaint_all()
    return n


def untaint_all():
    """The TaintNodesByCondition admission plugin adds node.kubernetes.io/not-ready:NoSchedule to every
    new Node; the node lifecycle controller would remove it once the node is Ready. No controller runs
    here, so remove it directly."""
    from concurrent.futures import ThreadPoolExecutor
    names = [x["metadata"]["name"] for x in c.req("GET", "/api/v1/nodes")["items"] if x["spec"].get("taints")]
    with ThreadPoolExecutor(16) as ex:
        list(ex.map(lambda nm: c.req("PATCH", f"/api/v1/nodes/{nm}", {"spec": {"taints": None}},
                                     ctype="application/merge-patch+json"), names))


def setup_ns():
    c.req("POST", "/api/v1/namespaces", {"apiVersion": "v1", "kind": "Namespace", "metadata": {"name": NS}}, ok=(201, 409))
    c.req("POST", f"/api/v1/namespaces/{NS}/serviceaccounts",
          {"apiVersion": "v1", "kind": "ServiceAccount", "metadata": {"name": "default"}}, ok=(201, 409))


def delete_pods():
    c.req("DELETE", f"/api/v1/namespaces/{NS}/pods?gracePeriodSeconds=0", ok=(200,))
    for _ in range(600):
        if not c.req("GET", f"/api/v1/namespaces/{NS}/pods?limit=1")["items"]:
            return
        time.sleep(0.2)
    raise RuntimeError("pods not deleted")


def sched_config(path, pct, qps, batchable):
    cfg = {
        "apiVersion": "kubescheduler.config.k8s.io/v1", "kind": "KubeSchedulerConfiguration",
        "clientConnection": {"kubeconfig": f"{SCRATCH}/sched.kubeconfig", "qps": qps, "burst": max(100, qps)},
        "leaderElection": {"leaderElect": False},
        "percentageOfNodesToScore": pct,
        "profiles": [{"schedulerName": "default-scheduler"}],
    }
    if batchable:
        # PodTopologySpread's system default constraints make every pod unsignable, which turns
        # opportunistic batching off (plugin.go SignPod). Replacing them with an empty list makes
        # identical pods batchable.
        cfg["profiles"][0]["pluginConfig"] = [{"name": "PodTopologySpread", "args": {
            "defaultingType": "List", "defaultConstraints": []}}]
    with open(path, "w") as f:
        json.dump(cfg, f)


def metrics():
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    with urllib.request.urlopen(f"https://127.0.0.1:{SCHED_PORT}/metrics", context=ctx, timeout=10) as r:
        return r.read().decode()


def hist(text, name, match=""):
    """Return (buckets [(le, cum)], sum, count) for one histogram series."""
    b, s, n = [], 0.0, 0
    for line in text.splitlines():
        if line.startswith("#") or match not in line:
            continue
        if line.startswith(name + "_bucket"):
            le = re.search(r'[{,]le="([^"]+)"', line).group(1)
            b.append((float("inf") if le == "+Inf" else float(le), float(line.rsplit(" ", 1)[1])))
        elif line.startswith(name + "_sum"):
            s += float(line.rsplit(" ", 1)[1])
        elif line.startswith(name + "_count"):
            n += int(float(line.rsplit(" ", 1)[1]))
    return b, s, n


def hq(buckets, q):
    """Quantile from cumulative buckets by linear interpolation (Prometheus histogram_quantile)."""
    total = buckets[-1][1]
    rank, prev_le, prev_c = q * total, 0.0, 0.0
    for le, cum in buckets:
        if cum >= rank:
            if le == float("inf"):
                return prev_le
            return prev_le + (le - prev_le) * (rank - prev_c) / max(cum - prev_c, 1e-9)
        prev_le, prev_c = le, cum
    return prev_le


def counter(text, name, match=""):
    v = 0.0
    for line in text.splitlines():
        if line.startswith(name) and match in line and not line.startswith("#"):
            v += float(line.rsplit(" ", 1)[1])
    return v


BIND = re.compile(r'^I(\d{4}) (\d\d):(\d\d):(\d\d\.\d+).*Successfully bound pod to node.*evaluatedNodes=(\d+) feasibleNodes=(\d+)')


def parse_log(path):
    ts, ev, fe = [], [], []
    with open(path) as f:
        for line in f:
            m = BIND.match(line)
            if m:
                h, mi, s = int(m.group(2)), int(m.group(3)), float(m.group(4))
                ts.append(h * 3600 + mi * 60 + s)
                ev.append(int(m.group(5)))
                fe.append(int(m.group(6)))
    return ts, ev, fe


def one_run(n, pct, batchable, qps, pods, rep, out):
    delete_pods()
    c.create_many(f"/api/v1/namespaces/{NS}/pods", [pod(i) for i in range(pods)], workers=16)
    cfgp = f"{SCRATCH}/sched-config.json"
    sched_config(cfgp, pct, qps, batchable)
    logp = f"{SCRATCH}/sched-run.txt"
    args = [SCHED, f"--config={cfgp}", "--bind-address=127.0.0.1", f"--secure-port={SCHED_PORT}",
            "--authorization-always-allow-paths=/healthz,/readyz,/livez,/metrics", "-v=2"]
    t0 = time.time()
    with open(logp, "w") as lf:
        p = subprocess.Popen(args, stdout=lf, stderr=subprocess.STDOUT)
    try:
        while True:
            time.sleep(0.5)
            ts, _, _ = parse_log(logp)
            if len(ts) >= pods:
                break
            if time.time() - t0 > 300:
                raise RuntimeError(f"timeout, {len(ts)} bound")
        m = metrics()
    finally:
        p.terminate()
        p.wait()
    ts, ev, fe = parse_log(logp)
    ts = sorted(ts)
    span = ts[-1] - ts[0]
    b, s, cnt = hist(m, "scheduler_scheduling_algorithm_duration_seconds")
    fb, fs, fc = hist(m, "scheduler_framework_extension_point_duration_seconds", 'extension_point="Filter"')
    sb, ss, sc = hist(m, "scheduler_framework_extension_point_duration_seconds", 'extension_point="Score"')
    rec = {
        "nodes": n, "pct": pct, "batchable": batchable, "qps": qps, "pods": pods, "rep": rep,
        "bound": len(ts), "span_s": round(span, 4), "pods_per_s": round((len(ts) - 1) / span, 2),
        "algo_mean_ms": round(1000 * s / cnt, 4) if cnt else None,
        "algo_p50_ms": round(1000 * hq(b, 0.5), 4) if cnt else None,
        "algo_p99_ms": round(1000 * hq(b, 0.99), 4) if cnt else None,
        "algo_count": cnt,
        "filter_mean_ms": round(1000 * fs / fc, 4) if fc else None,
        "score_mean_ms": round(1000 * ss / sc, 4) if sc else None, "score_count": sc,
        "evaluated_median": sorted(ev)[len(ev) // 2], "evaluated_min": min(ev), "evaluated_max": max(ev),
        "feasible_median": sorted(fe)[len(fe) // 2],
        "batch_hint_used": counter(m, "scheduler_batch_attempts_total", 'result="hint_used"'),
        "batch_no_hint": counter(m, "scheduler_batch_attempts_total", 'result="no_hint"'),
    }
    print(json.dumps(rec), flush=True)
    out.write(json.dumps(rec) + "\n")
    out.flush()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--nodes", default="100,1000,5000")
    ap.add_argument("--reps", type=int, default=3)
    ap.add_argument("--pods", type=int, default=1000)
    ap.add_argument("--configs", default="0:0:5000,100:0:5000,10:0:5000,0:1:5000,100:1:5000,0:0:50",
                    help="pct:batchable:qps triples (batchable 1 = PodTopologySpread default constraints removed)")
    a = ap.parse_args()
    subprocess.run(["/opt/k8s/cluster/kubeconfig.sh", str(PORT), "scheduler-token", f"{SCRATCH}/sched.kubeconfig"], check=True)
    setup_ns()
    configs = [tuple(int(x) for x in t.split(":")) for t in a.configs.split(",")]
    done = set()
    if os.path.exists(a.out):
        for line in open(a.out):
            r = json.loads(line)
            done.add((r["nodes"], r["rep"]))
    with open(a.out, "a") as out:
        for n in [int(x) for x in a.nodes.split(",")]:
            ensure_nodes(n)
            reps = [r for r in range(a.reps) if (n, r) not in done]
            while reps:
                # Pod creation, the scheduler runs and pod deletion all load the API server, so they
                # all happen inside one lock hold; a hold covers further repetitions while the
                # previous repetition's duration still fits in about 8 minutes.
                with open(LOCK, "w") as lk:
                    fcntl.flock(lk, fcntl.LOCK_EX)
                    t = time.time()
                    while reps:
                        t1 = time.time()
                        rep = reps.pop(0)
                        for pct, batchable, qps in configs:
                            one_run(n, pct, bool(batchable), qps, a.pods, rep, out)
                        delete_pods()
                        if time.time() - t + (time.time() - t1) > 480:
                            break
                    print(f"# lock held {time.time() - t:.0f} s", flush=True)
    delete_pods()


if __name__ == "__main__":
    main()
