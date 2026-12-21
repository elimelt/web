"""Record where the real kube-scheduler v1.38.0 places a sequence of pods on a small heterogeneous
cluster, under the LeastAllocated and MostAllocated scoring strategies of NodeResourcesFit.

The cluster is eight fake Node objects on a private control plane (start-cp.sh 4, no
controller-manager), with different sizes, labels, a NoSchedule taint, a PreferNoSchedule taint,
a cordoned node, cached container images, and four pods already bound to nodes. The scheduler runs
with -v=10, which logs every plugin's weighted score and every node's total for each pod; the
script parses those lines, so the figure's test can compare its own Filter and Score computation
with the scheduler's numbers node by node.

Pods are created one at a time; the next is created 1 s after the previous one is bound, longer
than the 500 ms maximum age of an opportunistic batch, so every pod is fully filtered and scored.

Usage: python3 placement.py OUT.json
"""
import json
import os
import re
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kapi import Client  # noqa: E402
from throughput import PORT, SCHED, SCHED_PORT, SCRATCH, delete_pods, setup_ns, NS  # noqa: E402

c = Client(PORT)
GI = 1024 ** 3
ML_IMAGE = "lab.local/ml:v1"

# name, cpu, memory (Gi), zone, extra labels, taints, unschedulable, images [(name, bytes)]
NODES = [
    ("small-a", 4, 16, "a", {}, [], False, []),
    ("small-b", 4, 16, "b", {}, [], False, []),
    ("medium-a", 8, 32, "a", {}, [], False, [(ML_IMAGE, 800_000_000)]),
    ("large-b", 16, 64, "b", {}, [], False, [(ML_IMAGE, 800_000_000)]),
    ("highmem-c", 8, 64, "c", {}, [], False, []),
    ("gpu-a", 16, 64, "a", {"accelerator": "gpu"}, [{"key": "dedicated", "value": "gpu", "effect": "NoSchedule"}], False, []),
    ("spot-c", 8, 32, "c", {"lifecycle": "spot"}, [{"key": "spot", "value": "true", "effect": "PreferNoSchedule"}], False, []),
    ("cordoned-b", 8, 32, "b", {}, [], True, []),
]

# pods already running before the sequence: node, cpu (m), memory (Gi)
EXISTING = [("medium-a", 3000, 6), ("large-b", 4000, 16), ("highmem-c", 1000, 40), ("small-b", 1000, 2)]

# the sequence: name, cpu (m) or None, memory (Mi) or None, extra spec
TOL_GPU = [{"key": "dedicated", "operator": "Equal", "value": "gpu", "effect": "NoSchedule"}]
TOL_SPOT = [{"key": "spot", "operator": "Exists", "effect": "PreferNoSchedule"}]


def pref(key, values, weight):
    return {"nodeAffinity": {"preferredDuringSchedulingIgnoredDuringExecution": [
        {"weight": weight, "preference": {"matchExpressions": [{"key": key, "operator": "In", "values": values}]}}]}}


SEQUENCE = [
    ("web-1", 500, 1024, {}),
    ("web-2", 500, 1024, {}),
    ("web-3", 500, 1024, {}),
    ("api-1", 1000, 2048, {}),
    ("cache-1", 500, 8192, {}),
    ("batch-1", 2000, 2048, {}),
    ("big-1", 6000, 12288, {}),
    ("ml-1", 2000, 4096, {"image": ML_IMAGE}),
    ("gpu-1", 2000, 8192, {"tolerations": TOL_GPU, "nodeSelector": {"accelerator": "gpu"}}),
    ("spot-1", 1000, 2048, {"tolerations": TOL_SPOT, "affinity": pref("lifecycle", ["spot"], 100)}),
    ("zonec-1", 1000, 2048, {"affinity": pref("topology.kubernetes.io/zone", ["zone-c"], 80)}),
    ("besteffort-1", None, None, {}),
    ("huge-1", 10000, 20480, {}),
    ("web-4", 500, 1024, {}),
]


def node_obj(name, cpu, mem, zone, labels, taints, unsched, images):
    res = {"cpu": str(cpu), "memory": f"{mem}Gi", "pods": "110", "ephemeral-storage": "100Gi"}
    lab = {"kubernetes.io/hostname": name, "kubernetes.io/os": "linux", "kubernetes.io/arch": "amd64",
           "topology.kubernetes.io/zone": f"zone-{zone}", **labels}
    return {"apiVersion": "v1", "kind": "Node",
            "metadata": {"name": name, "labels": lab},
            "spec": {"unschedulable": unsched},
            "status": {"capacity": res, "allocatable": res,
                       "images": [{"names": [n], "sizeBytes": b} for n, b in images],
                       "conditions": [{"type": "Ready", "status": "True", "reason": "KubeletReady",
                                       "lastHeartbeatTime": "2026-12-21T00:00:00Z",
                                       "lastTransitionTime": "2026-12-21T00:00:00Z"}]}}


def pod_obj(name, cpu, mem, extra, node=None, labels=None):
    ctr = {"name": "c", "image": extra.get("image", "lab.local/tools:v1")}
    if cpu is not None:
        ctr["resources"] = {"requests": {"cpu": f"{cpu}m", "memory": f"{mem}Mi"}}
    spec = {"automountServiceAccountToken": False, "containers": [ctr]}
    for k in ("tolerations", "nodeSelector", "affinity"):
        if k in extra:
            spec[k] = extra[k]
    if node:
        spec["nodeName"] = node
    return {"apiVersion": "v1", "kind": "Pod", "metadata": {"name": name, "namespace": NS, "labels": labels or {}},
            "spec": spec}


def reset_cluster():
    delete_pods()
    for x in c.req("GET", "/api/v1/nodes")["items"]:
        c.req("DELETE", f"/api/v1/nodes/{x['metadata']['name']}")
    for spec in NODES:
        c.req("POST", "/api/v1/nodes", node_obj(*spec))
    # TaintNodesByCondition adds node.kubernetes.io/not-ready on creation; put back only our own taints.
    for name, _, _, _, _, taints, _, _ in NODES:
        c.req("PATCH", f"/api/v1/nodes/{name}", {"spec": {"taints": taints or None}},
              ctype="application/merge-patch+json")
    for i, (node, cpu, mem) in enumerate(EXISTING):
        c.req("POST", f"/api/v1/namespaces/{NS}/pods",
              pod_obj(f"existing-{i}", cpu, mem * 1024, {}, node=node, labels={"role": "existing"}))


def config(path, strategy):
    cfg = {"apiVersion": "kubescheduler.config.k8s.io/v1", "kind": "KubeSchedulerConfiguration",
           "clientConnection": {"kubeconfig": f"{SCRATCH}/sched.kubeconfig"},
           "leaderElection": {"leaderElect": False},
           "profiles": [{"schedulerName": "default-scheduler", "pluginConfig": [
               {"name": "NodeResourcesFit", "args": {"scoringStrategy": {
                   "type": strategy, "resources": [{"name": "cpu", "weight": 1}, {"name": "memory", "weight": 1}]}}}]}]}
    with open(path, "w") as f:
        json.dump(cfg, f)


PLUGIN = re.compile(r'"Plugin scored node for pod" pod="bench/([^"]+)" plugin="([^"]+)" node="([^"]+)" score=(-?\d+)')
TOTAL = re.compile(r'"Calculated node\'s final score for pod" pod="bench/([^"]+)" node="([^"]+)" score=(-?\d+)')


def run(strategy):
    reset_cluster()
    cfgp, logp = f"{SCRATCH}/placement-{strategy}.json", f"{SCRATCH}/placement-{strategy}.txt"
    config(cfgp, strategy)
    with open(logp, "w") as lf:
        p = subprocess.Popen([SCHED, f"--config={cfgp}", "--bind-address=127.0.0.1", f"--secure-port={SCHED_PORT}", "-v=10"],
                             stdout=lf, stderr=subprocess.STDOUT)
    placed = []
    try:
        time.sleep(3)
        for name, cpu, mem, extra in SEQUENCE:
            c.req("POST", f"/api/v1/namespaces/{NS}/pods", pod_obj(name, cpu, mem, extra, labels={"role": "seq"}))
            for _ in range(300):
                nn = c.req("GET", f"/api/v1/namespaces/{NS}/pods/{name}")["spec"].get("nodeName")
                if nn:
                    break
                time.sleep(0.1)
            placed.append(nn)
            time.sleep(1.0)
    finally:
        p.terminate()
        p.wait()
    plugins, totals = {}, {}
    with open(logp) as f:
        for line in f:
            m = PLUGIN.search(line)
            if m:
                plugins.setdefault(m.group(1), {}).setdefault(m.group(3), {})[m.group(2)] = int(m.group(4))
            m = TOTAL.search(line)
            if m:
                totals.setdefault(m.group(1), {})[m.group(2)] = int(m.group(3))
    return {"placed": placed, "plugin_scores": plugins, "totals": totals}


def main():
    subprocess.run(["/opt/k8s/cluster/kubeconfig.sh", str(PORT), "scheduler-token", f"{SCRATCH}/sched.kubeconfig"], check=True)
    setup_ns()
    out = {"nodes": [dict(zip(["name", "cpu", "memGi", "zone", "labels", "taints", "unschedulable", "images"], n)) for n in NODES],
           "existing": [dict(zip(["node", "cpuMilli", "memGi"], e)) for e in EXISTING],
           "sequence": [{"name": n, "cpuMilli": cpu, "memMi": mem, **extra} for n, cpu, mem, extra in SEQUENCE],
           "runs": {}}
    for strategy in ("LeastAllocated", "MostAllocated"):
        out["runs"][strategy] = run(strategy)
        print(strategy, out["runs"][strategy]["placed"], flush=True)
    delete_pods()
    with open(sys.argv[1], "w") as f:
        json.dump(out, f, indent=1)


if __name__ == "__main__":
    main()
