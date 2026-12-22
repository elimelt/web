"""Minimal watch recorder for a Kubernetes API server (stdlib only).

Opens one watch per resource type in a namespace, starting at the resourceVersion of a fresh
list, and appends every event as a JSON line with the local receipt time (CLOCK_REALTIME, ns).
"""
import http.client, json, ssl, threading, time

RESOURCES = {
    "deployments": "/apis/apps/v1/namespaces/{ns}/deployments",
    "replicasets": "/apis/apps/v1/namespaces/{ns}/replicasets",
    "pods": "/api/v1/namespaces/{ns}/pods",
    "events": "/api/v1/namespaces/{ns}/events",
}


class Api:
    def __init__(self, host="127.0.0.1", port=6443, token="admin-token", ca="/opt/k8s/cluster/pki/ca.crt"):
        self.host, self.port, self.token = host, port, token
        self.ctx = ssl.create_default_context(cafile=ca)
        # The lab CA has no keyUsage extension; keep chain and hostname checks, drop only the strict-X.509 flag.
        self.ctx.verify_flags &= ~ssl.VERIFY_X509_STRICT

    def conn(self, timeout=None):
        return http.client.HTTPSConnection(self.host, self.port, context=self.ctx, timeout=timeout)

    def get(self, path):
        c = self.conn(10)
        c.request("GET", path, headers={"Authorization": "Bearer " + self.token})
        r = c.getresponse()
        body = r.read()
        c.close()
        if r.status != 200:
            raise RuntimeError(f"GET {path}: {r.status} {body[:200]!r}")
        return json.loads(body)


class Recorder:
    def __init__(self, api, ns, out_path, resources=RESOURCES):
        self.api, self.ns, self.out = api, ns, open(out_path, "w")
        self.lock = threading.Lock()
        self.stop_flag = threading.Event()
        self.threads, self.conns = [], []
        self.resources = resources
        self.count = 0

    def _watch(self, name, path, rv):
        c = self.api.conn(None)
        self.conns.append(c)
        q = f"{path}?watch=1&resourceVersion={rv}&allowWatchBookmarks=false"
        c.request("GET", q, headers={"Authorization": "Bearer " + self.api.token})
        r = c.getresponse()
        while not self.stop_flag.is_set():
            try:
                line = r.readline()
            except Exception:
                break
            if not line:
                break
            t = time.time_ns()
            ev = json.loads(line)
            with self.lock:
                self.out.write(json.dumps({"t_ns": t, "res": name, "type": ev["type"], "obj": ev["object"]}) + "\n")
                self.count += 1

    def start(self):
        for name, tmpl in self.resources.items():
            path = tmpl.format(ns=self.ns)
            rv = self.api.get(path)["metadata"]["resourceVersion"]
            th = threading.Thread(target=self._watch, args=(name, path, rv), daemon=True)
            th.start()
            self.threads.append(th)
        time.sleep(0.3)

    def mark(self, label, **kw):
        with self.lock:
            self.out.write(json.dumps({"t_ns": time.time_ns(), "mark": label, **kw}) + "\n")

    def stop(self):
        self.stop_flag.set()
        for c in self.conns:
            try:
                c.sock.shutdown(2)
            except Exception:
                pass
            try:
                c.close()
            except Exception:
                pass
        with self.lock:
            self.out.flush()
            self.out.close()
