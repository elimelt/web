"""Private control plane check of write attribution: a Node object with no kubelet behind it, and a loop that
plays the kubelet's API part (pod status Ready, final delete) as the admin user, so a Deployment can roll out.
The audit log then names the user of every write. Usage: python3 fake_node.py PORT OUTDIR
"""
import json, os, subprocess, sys, threading, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwatch import Api

port, outdir = int(sys.argv[1]), sys.argv[2]
api = Api(port=port)
KC = ["/opt/k8s/bin/kubectl", "--kubeconfig", f"/opt/k8s/cluster/cp{port-6443}.kubeconfig"]


def req(method, path, body=None, ctype="application/json"):
    c = api.conn(10)
    c.request(method, path, body=json.dumps(body) if body is not None else None,
              headers={"Authorization": "Bearer admin-token", "Content-Type": ctype})
    r = c.getresponse(); data = r.read(); c.close()
    return r.status, data


now = lambda: time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
req("POST", "/api/v1/nodes", {"apiVersion": "v1", "kind": "Node", "metadata": {"name": "fake", "labels": {"kubernetes.io/hostname": "fake"}}})


def heartbeat():
    st = {"status": {"capacity": {"cpu": "4", "memory": "15Gi", "pods": "110"}, "allocatable": {"cpu": "4", "memory": "15Gi", "pods": "110"},
                     "conditions": [{"type": "Ready", "status": "True", "reason": "KubeletReady", "lastHeartbeatTime": now(), "lastTransitionTime": now()}]}}
    print(req("PATCH", "/api/v1/nodes/fake/status", st, "application/strategic-merge-patch+json")[0], flush=True)


heartbeat()
stop = False


def loop():
    while not stop:
        s, data = req("GET", "/api/v1/namespaces/p1/pods")
        for p in json.loads(data)["items"]:
            name = p["metadata"]["name"]
            if p["spec"].get("nodeName") != "fake":
                continue
            if p["metadata"].get("deletionTimestamp"):
                req("DELETE", f"/api/v1/namespaces/p1/pods/{name}", {"kind": "DeleteOptions", "apiVersion": "v1", "gracePeriodSeconds": 0})
                continue
            conds = {c["type"]: c["status"] for c in p.get("status", {}).get("conditions", [])}
            if conds.get("Ready") != "True":
                t = now()
                st = {"status": {"phase": "Running", "podIP": "10.244.9.9", "startTime": t,
                                 "conditions": [{"type": k, "status": "True", "lastTransitionTime": t} for k in ("PodReadyToStartContainers", "Initialized", "ContainersReady", "Ready")],
                                 "containerStatuses": [{"name": "app", "ready": True, "started": True, "restartCount": 0, "image": "lab.local/tools:v1", "imageID": "", "state": {"running": {"startedAt": t}}}]}}
                req("PATCH", f"/api/v1/namespaces/p1/pods/{name}/status", st, "application/strategic-merge-patch+json")
        time.sleep(0.2)


th = threading.Thread(target=loop, daemon=True); th.start()
req("POST", "/api/v1/namespaces", {"apiVersion": "v1", "kind": "Namespace", "metadata": {"name": "p1"}})
time.sleep(4)
from run_cascade import manifest
from kwatch import Recorder
rec = Recorder(api, "p1", os.path.join(outdir, "cp9-watch.jsonl")); rec.start()
for v in ("v1", "v2"):
    rec.mark("apply-" + v)
    subprocess.run(KC + ["-n", "p1", "apply", "-f", "-"], input=manifest(v).encode(), check=True)
    t0 = time.time()
    while time.time() - t0 < 60:
        d = json.loads(req("GET", "/apis/apps/v1/namespaces/p1/deployments/web")[1])
        s = d.get("status", {})
        if s.get("observedGeneration") == d["metadata"]["generation"] and s.get("updatedReplicas") == 3 and s.get("availableReplicas") == 3 and s.get("replicas") == 3:
            break
        time.sleep(0.2)
    print(v, "done", round(time.time() - t0, 2), flush=True)
    time.sleep(3)
rec.stop()
stop = True
