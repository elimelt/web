"""Minimal Kubernetes API client for the experiments (standard library only).

Reads the server, CA and bearer token from a kubeconfig of the form the lab
cluster uses (token auth, CA file). Used by startup.py, syscalls.py, memory.py.
"""
import json
import os
import re
import ssl
import time
import urllib.request

KUBECONFIG = os.environ.get("KUBECONFIG", "/opt/k8s/cluster/cp0.kubeconfig")


def _cfg():
    text = open(KUBECONFIG).read()
    server = re.search(r'server:\s*"?([^",}\s]+)', text).group(1)
    ca = re.search(r"certificate-authority:\s*([^,}\s]+)", text).group(1)
    token = re.search(r"token:\s*([^,}\s]+)", text).group(1)
    return server, ca, token


SERVER, CA, TOKEN = _cfg()
CTX = ssl.create_default_context(cafile=CA)
# the lab CA lacks a keyUsage extension, which Python 3.13 rejects in strict mode
CTX.verify_flags &= ~ssl.VERIFY_X509_STRICT


def req(method, path, body=None, stream=False, timeout=120):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(SERVER + path, data=data, method=method)
    r.add_header("Authorization", "Bearer " + TOKEN)
    if data is not None:
        r.add_header("Content-Type", "application/json")
    resp = urllib.request.urlopen(r, context=CTX, timeout=timeout)
    if stream:
        return resp
    return json.loads(resp.read() or b"null")


def create_pod(ns, pod):
    return req("POST", f"/api/v1/namespaces/{ns}/pods", pod)


def get_pod(ns, name):
    return req("GET", f"/api/v1/namespaces/{ns}/pods/{name}")


def delete_pod(ns, name, grace=0):
    try:
        req("DELETE", f"/api/v1/namespaces/{ns}/pods/{name}", {"gracePeriodSeconds": grace})
    except urllib.error.HTTPError as e:
        if e.code != 404:
            raise


def wait_gone(ns, name, timeout=120):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            get_pod(ns, name)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return
            raise
        time.sleep(0.1)
    raise TimeoutError(name)


def ready(pod):
    for c in pod.get("status", {}).get("conditions", []) or []:
        if c["type"] == "Ready" and c["status"] == "True":
            return True
    return False


def watch_pods(ns, rv, label=None, timeout=300):
    """Yield (monotonic time, wall time, event type, pod) for pods in ns from rv."""
    q = f"/api/v1/namespaces/{ns}/pods?watch=1&resourceVersion={rv}&timeoutSeconds={timeout}"
    if label:
        q += "&labelSelector=" + label
    resp = req("GET", q, stream=True, timeout=timeout + 10)
    for line in resp:
        ev = json.loads(line)
        yield time.monotonic(), time.time(), ev["type"], ev["object"]


def logs(ns, name, container="c"):
    """Container output, read from the kubelet's CRI log file on this node (the
    lab's API server cannot reach the kubelet's log endpoint)."""
    uid = get_pod(ns, name)["metadata"]["uid"]
    d = f"/var/log/pods/{ns}_{name}_{uid}/{container}"
    out = []
    for f in sorted(os.listdir(d)):
        for line in open(os.path.join(d, f)):
            # CRI format: <RFC3339 time> <stream> <P|F> <text>
            parts = line.rstrip("\n").split(" ", 3)
            if len(parts) == 4:
                out.append(parts[3])
    return "\n".join(out)


def pod_spec(name, runtime, image, command, labels=None, volume=False, restart="Always"):
    spec = {
        "terminationGracePeriodSeconds": 0,
        "restartPolicy": restart,
        "containers": [{"name": "c", "image": image, "imagePullPolicy": "Never", "command": command}],
    }
    if runtime != "runc":
        spec["runtimeClassName"] = runtime
    if volume:
        spec["volumes"] = [{"name": "vol", "emptyDir": {}}]
        spec["containers"][0]["volumeMounts"] = [{"name": "vol", "mountPath": "/vol"}]
    return {"apiVersion": "v1", "kind": "Pod", "metadata": {"name": name, "labels": labels or {}}, "spec": spec}
