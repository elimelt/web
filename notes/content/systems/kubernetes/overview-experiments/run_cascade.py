"""Record every write in namespace p1 during `kubectl apply` of a 3-replica Deployment and a rolling update.

Usage: flock /tmp/k8s-bench.lock python3 run_cascade.py OUTDIR RUNS
Writes OUTDIR/cascade-<i>.jsonl (raw watch events with receipt times and phase marks).
"""
import json, os, subprocess, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwatch import Api, Recorder

NS = "p1"
KUBECTL = ["/opt/k8s/bin/kubectl", "--kubeconfig", "/opt/k8s/cluster/cp0.kubeconfig", "-n", NS]


def manifest(version):
    return f"""apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
  namespace: {NS}
spec:
  replicas: 3
  selector:
    matchLabels: {{app: web}}
  template:
    metadata:
      labels: {{app: web}}
    spec:
      terminationGracePeriodSeconds: 1
      containers:
      - name: app
        image: lab.local/tools:v1
        imagePullPolicy: Never
        command: ["/bin/tools", "sleep", "3600"]
        env: [{{name: VERSION, value: "{version}"}}]
        resources:
          requests: {{cpu: 10m, memory: 16Mi}}
"""


def apply(text):
    subprocess.run(KUBECTL + ["apply", "-f", "-"], input=text.encode(), check=True, stdout=subprocess.DEVNULL)


def wait_done(api, timeout=120):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            d = api.get(f"/apis/apps/v1/namespaces/{NS}/deployments/web")
            s = d.get("status", {})
            pods = api.get(f"/api/v1/namespaces/{NS}/pods")["items"]
            if (s.get("observedGeneration") == d["metadata"]["generation"] and s.get("updatedReplicas") == 3
                    and s.get("availableReplicas") == 3 and s.get("replicas") == 3 and len(pods) == 3
                    and all(p["metadata"].get("deletionTimestamp") is None for p in pods)):
                return time.time() - t0
        except RuntimeError:
            pass
        time.sleep(0.1)
    raise SystemExit("timeout waiting for rollout")


def wait_empty(api, timeout=120):
    t0 = time.time()
    while time.time() - t0 < timeout:
        items = api.get(f"/api/v1/namespaces/{NS}/pods")["items"] + api.get(f"/apis/apps/v1/namespaces/{NS}/replicasets")["items"]
        if not items:
            return
        time.sleep(0.5)
    raise SystemExit("namespace did not empty")


def main(outdir, runs):
    api = Api()
    os.makedirs(outdir, exist_ok=True)
    for i in range(1, runs + 1):
        subprocess.run(KUBECTL + ["delete", "events", "--all"], stdout=subprocess.DEVNULL)
        wait_empty(api)
        rec = Recorder(api, NS, os.path.join(outdir, f"cascade-{i}.jsonl"))
        rec.start()
        rec.mark("apply-v1")
        apply(manifest("v1"))
        dt1 = wait_done(api)
        time.sleep(3)
        rec.mark("apply-v2")
        apply(manifest("v2"))
        dt2 = wait_done(api)
        time.sleep(4)
        rec.mark("end")
        rec.stop()
        print(f"run {i}: create {dt1:.2f}s rollout {dt2:.2f}s events {rec.count}", flush=True)
        subprocess.run(KUBECTL + ["delete", "deployment", "web", "--wait=true"], stdout=subprocess.DEVNULL)
        wait_empty(api)


if __name__ == "__main__":
    main(sys.argv[1], int(sys.argv[2]))
