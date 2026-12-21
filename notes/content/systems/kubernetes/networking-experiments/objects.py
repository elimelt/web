#!/usr/bin/env python3
"""objects.py: create or delete selectorless Services and hand-written EndpointSlices.

  objects.py create FIRST LAST E     Services s00001.. in namespace "bench", each with one TCP port 80
                                     and an EndpointSlice of E ready endpoints 10.250.1.1..E port 8080
  objects.py dist                    Service "dist" in namespace "dist" with endpoints 10.250.2.1-5
  objects.py node                    the Node object "kpnode" (InternalIP 10.250.255.1)
  objects.py bump NAME K             replace s<NAME>'s slice with endpoints 10.250.1.1..K (one-service change)
  objects.py demo                    six small Services in namespace "demo" (1 to 4 endpoints) for the figure
  objects.py get NS NAME             print a Service as JSON
  objects.py delete FIRST LAST       delete Services s<FIRST>..s<LAST> and their slices
  objects.py nsdelete                delete namespace "bench"

Stdlib only; talks to the private API server with the static admin token.
"""
import json, ssl, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor

API = "https://127.0.0.1:6448"
CTX = ssl.create_default_context(cafile="/opt/k8s/cluster/pki/ca.crt")
CTX.verify_flags &= ~ssl.VERIFY_X509_STRICT  # the lab CA lacks keyUsage, which Python 3.13 checks by default
HDR = {"Authorization": "Bearer admin-token", "Content-Type": "application/json"}


def req(method, path, body=None, ok=(200, 201, 404, 409)):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(API + path, data=data, method=method, headers=HDR)
    try:
        with urllib.request.urlopen(r, context=CTX) as resp:
            return resp.status, json.loads(resp.read() or b"{}")
    except urllib.error.HTTPError as e:
        if e.code in ok:
            return e.code, {}
        raise


def ns(name):
    req("POST", "/api/v1/namespaces", {"apiVersion": "v1", "kind": "Namespace", "metadata": {"name": name}})


def svc(nsname, name):
    return req("POST", f"/api/v1/namespaces/{nsname}/services", {
        "apiVersion": "v1", "kind": "Service", "metadata": {"name": name},
        "spec": {"ports": [{"port": 80, "protocol": "TCP", "targetPort": 8080}]}})


def slice_body(name, addrs):
    return {"apiVersion": "discovery.k8s.io/v1", "kind": "EndpointSlice",
            "metadata": {"name": name + "-x", "labels": {"kubernetes.io/service-name": name,
                                                         "endpointslice.kubernetes.io/managed-by": "bench"}},
            "addressType": "IPv4",
            "endpoints": [{"addresses": [a], "conditions": {"ready": True}} for a in addrs],
            "ports": [{"name": "", "port": 8080, "protocol": "TCP"}]}


def eps(nsname, name, addrs):
    return req("POST", f"/apis/discovery.k8s.io/v1/namespaces/{nsname}/endpointslices", slice_body(name, addrs))


def one(i, e):
    name = f"s{i:05d}"
    svc("bench", name)
    eps("bench", name, [f"10.250.1.{k}" for k in range(1, e + 1)])


def main():
    cmd = sys.argv[1]
    if cmd == "create":
        first, last, e = map(int, sys.argv[2:5])
        ns("bench")
        with ThreadPoolExecutor(16) as ex:
            list(ex.map(lambda i: one(i, e), range(first, last + 1)))
    elif cmd == "dist":
        ns("dist")
        svc("dist", "dist")
        eps("dist", "dist", [f"10.250.2.{k}" for k in range(1, 6)])
    elif cmd == "node":
        req("POST", "/api/v1/nodes", {"apiVersion": "v1", "kind": "Node", "metadata": {"name": "kpnode"},
                                      "status": {"addresses": [{"type": "InternalIP", "address": "10.250.255.1"}]}})
        # status is ignored on create; set it through the status subresource
        s, n = req("GET", "/api/v1/nodes/kpnode")
        n["status"] = {"addresses": [{"type": "InternalIP", "address": "10.250.255.1"}]}
        req("PUT", "/api/v1/nodes/kpnode/status", n)
    elif cmd == "bump":
        name, k = f"s{int(sys.argv[2]):05d}", int(sys.argv[3])
        s, cur = req("GET", f"/apis/discovery.k8s.io/v1/namespaces/bench/endpointslices/{name}-x")
        body = slice_body(name, [f"10.250.1.{j}" for j in range(1, k + 1)])
        body["metadata"]["resourceVersion"] = cur["metadata"]["resourceVersion"]
        req("PUT", f"/apis/discovery.k8s.io/v1/namespaces/bench/endpointslices/{name}-x", body)
    elif cmd == "demo":
        ns("demo")
        for name, k in (("web", 3), ("api", 2), ("db", 1), ("cache", 4), ("auth", 2), ("search", 3)):
            svc("demo", name)
            eps("demo", name, [f"10.250.1.{j}" for j in range(1, k + 1)])
    elif cmd == "get":
        print(json.dumps(req("GET", f"/api/v1/namespaces/{sys.argv[2]}/services/{sys.argv[3]}")[1]))
    elif cmd == "delete":
        first, last = map(int, sys.argv[2:4])

        def rm(i):
            req("DELETE", f"/api/v1/namespaces/bench/services/s{i:05d}")
            req("DELETE", f"/apis/discovery.k8s.io/v1/namespaces/bench/endpointslices/s{i:05d}-x")
        with ThreadPoolExecutor(16) as ex:
            list(ex.map(rm, range(first, last + 1)))
    elif cmd == "nsdelete":
        req("DELETE", "/api/v1/namespaces/bench")


if __name__ == "__main__":
    main()
