"""Minimal Kubernetes API client (stdlib only) used by the scheduler experiments.

It talks to a private control plane with a static bearer token; one HTTPS
connection per thread, so a thread pool can create objects concurrently.
"""
import http.client
import json
import ssl
import threading
from concurrent.futures import ThreadPoolExecutor

CA = "/opt/k8s/cluster/pki/ca.crt"


class Client:
    def __init__(self, port, token="admin-token", host="127.0.0.1"):
        self.host, self.port, self.token = host, port, token
        self.ctx = ssl.create_default_context(cafile=CA)
        # the lab CA lacks a keyUsage extension, which Python 3.13's strict mode rejects
        self.ctx.verify_flags &= ~ssl.VERIFY_X509_STRICT
        self.local = threading.local()

    def _conn(self):
        c = getattr(self.local, "conn", None)
        if c is None:
            c = http.client.HTTPSConnection(self.host, self.port, context=self.ctx, timeout=120)
            self.local.conn = c
        return c

    def req(self, method, path, body=None, ctype="application/json", ok=(200, 201, 202)):
        data = None if body is None else (body if isinstance(body, bytes) else json.dumps(body).encode())
        hdr = {"Authorization": f"Bearer {self.token}", "Accept": "application/json"}
        if data is not None:
            hdr["Content-Type"] = ctype
        for attempt in range(3):
            try:
                c = self._conn()
                c.request(method, path, body=data, headers=hdr)
                r = c.getresponse()
                out = r.read()
                break
            except (http.client.HTTPException, OSError):
                self.local.conn = None
                if attempt == 2:
                    raise
        if r.status not in ok:
            raise RuntimeError(f"{method} {path}: {r.status} {out[:300]!r}")
        return json.loads(out) if out else None

    def create_many(self, path, objs, workers=16):
        with ThreadPoolExecutor(workers) as ex:
            list(ex.map(lambda o: self.req("POST", path, o, ok=(201, 409)), objs))
