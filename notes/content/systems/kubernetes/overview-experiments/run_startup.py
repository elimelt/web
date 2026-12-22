"""Pod startup latency over many pods: create a Deployment of N pods, record the watch stream, and keep the
kubelet and containerd log lines written during the run.

Usage: flock /tmp/k8s-bench.lock python3 run_startup.py OUTDIR RUNS [N]
Writes OUTDIR/startup-<i>.jsonl (watch events), OUTDIR/startup-<i>.kubelet.txt and .containerd.txt (log lines
that mention the namespace or one of the run's sandboxes, copied after the run).
"""
import json, os, re, subprocess, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwatch import Api, Recorder
from run_cascade import KUBECTL, NS, wait_empty

KLOG = "/var/log/k8s-node/kubelet.log"
CLOG = "/var/log/k8s-node/containerd.log"


def manifest(n):
    return f"""apiVersion: apps/v1
kind: Deployment
metadata: {{name: s{n}, namespace: {NS}}}
spec:
  replicas: {n}
  selector: {{matchLabels: {{app: s{n}}}}}
  template:
    metadata: {{labels: {{app: s{n}}}}}
    spec:
      terminationGracePeriodSeconds: 1
      containers:
      - name: app
        image: lab.local/tools:v1
        imagePullPolicy: Never
        command: ["/bin/tools", "sleep", "3600"]
        resources: {{requests: {{cpu: 10m, memory: 16Mi}}}}
"""


def ready_count(api):
    pods = api.get(f"/api/v1/namespaces/{NS}/pods")["items"]
    return sum(1 for p in pods for c in p.get("status", {}).get("conditions", []) if c["type"] == "Ready" and c["status"] == "True")


def main(outdir, runs, n):
    api = Api()
    os.makedirs(outdir, exist_ok=True)
    for i in range(1, runs + 1):
        wait_empty(api)
        koff, coff = os.path.getsize(KLOG), os.path.getsize(CLOG)
        rec = Recorder(api, NS, os.path.join(outdir, f"startup-{i}.jsonl"))
        rec.start()
        rec.mark("apply")
        t0 = time.time()
        subprocess.run(KUBECTL + ["apply", "-f", "-"], input=manifest(n).encode(), check=True, stdout=subprocess.DEVNULL)
        while ready_count(api) < n:
            if time.time() - t0 > 300:
                raise SystemExit("timeout")
            time.sleep(0.2)
        dt = time.time() - t0
        time.sleep(3)
        rec.mark("end")
        rec.stop()
        with open(KLOG, "rb") as f:
            f.seek(koff)
            klines = [l for l in f.read().decode(errors="replace").splitlines() if f'"{NS}/' in l or f"_{NS}(" in l]
        with open(CLOG, "rb") as f:
            f.seek(coff)
            clines = f.read().decode(errors="replace").splitlines()
        sids = set()
        for l in clines:
            m = re.search(r'RunPodSandbox for name:\\"[^"\\]+\\" uid:\\"[^"\\]+\\" namespace:\\"' + NS + r'\\".*returns sandbox id \\"([0-9a-f]+)', l)
            if m:
                sids.add(m.group(1))
        cids = set()
        for l in clines:
            m = re.search(r'CreateContainer within sandbox \\"([0-9a-f]+)\\".*returns container id \\"([0-9a-f]+)', l)
            if m and m.group(1) in sids:
                cids.add(m.group(2))
        keep = [l for l in clines if f'namespace:\\"{NS}\\"' in l or any(s in l for s in sids) or any(c in l for c in cids)]
        open(os.path.join(outdir, f"startup-{i}.kubelet.txt"), "w").write("\n".join(klines) + "\n")
        open(os.path.join(outdir, f"startup-{i}.containerd.txt"), "w").write("\n".join(keep) + "\n")
        print(f"run {i}: {n} pods ready in {dt:.2f}s; {rec.count} watch events, {len(klines)} kubelet and {len(keep)} containerd lines", flush=True)
        subprocess.run(KUBECTL + ["delete", "deployment", f"s{n}", "--wait=true"], stdout=subprocess.DEVNULL)
        wait_empty(api)


if __name__ == "__main__":
    main(sys.argv[1], int(sys.argv[2]), int(sys.argv[3]) if len(sys.argv) > 3 else 30)
