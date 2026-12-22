"""Join the watch stream of the private control plane with its RequestResponse audit log by resourceVersion and
compare the attributed writer with the authenticated user of the request.
Usage: python3 check_audit.py WATCH.jsonl AUDIT.log"""
import json, sys
from attribute import attribute

USER = {"system:serviceaccount:kube-system:deployment-controller": "deployment-controller",
        "system:serviceaccount:kube-system:replicaset-controller": "replicaset-controller",
        "system:kube-scheduler": "scheduler", "admin": "admin"}
watch = [json.loads(l) for l in open(sys.argv[1])]
audit = [json.loads(l) for l in open(sys.argv[2])]
by_rv = {}
for a in audit:
    ro = a.get("responseObject") or {}
    o = a["objectRef"]
    if a["responseStatus"]["code"] >= 300 or o.get("namespace") != "p1":
        continue
    rv = (ro.get("metadata") or {}).get("resourceVersion")
    if o.get("subresource") == "binding":  # the response is a Status, not the pod
        by_rv.setdefault(("bind", o["name"]), USER.get(a["user"]["username"], a["user"]["username"]))
        continue
    if rv:
        by_rv[rv] = USER.get(a["user"]["username"], a["user"]["username"])
last, ok, bad, unmatched = {}, 0, [], 0
for w in sorted((w for w in watch if "obj" in w and w["res"] != "events"), key=lambda w: int(w["obj"]["metadata"]["resourceVersion"])):
    o = w["obj"]; kind = o["kind"] if "kind" in o else {"pods": "Pod", "replicasets": "ReplicaSet", "deployments": "Deployment"}[w["res"]]
    key = (kind, o["metadata"]["name"])
    writer, op, _ = attribute(kind, w["type"], last.get(key), o)
    last[key] = o
    rv = o["metadata"]["resourceVersion"]
    truth = by_rv.get(("bind", o["metadata"]["name"])) if op == "binding" else by_rv.get(rv)
    if truth is None:
        unmatched += 1
        print('UNMATCHED', rv, kind, o['metadata']['name'], w['type'], op, writer)
        continue
    # admin played the kubelet's API part on this control plane
    if truth == "admin" and writer in ("kubelet", "kubectl", "unknown"):
        ok += 1
    elif truth == writer:
        ok += 1
    else:
        bad.append((rv, kind, o["metadata"]["name"], w["type"], op, writer, truth))
print(f"matched {ok} writes, {len(bad)} mismatches, {unmatched} without an audit record")
for b in bad:
    print("MISMATCH", b)
