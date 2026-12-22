"""Attribute each watched write to the component that made it, from managedFields and API semantics.

managedFields records the field manager (the User-Agent prefix, e.g. "kube-controller-manager"), not the
controller inside the binary, and the pods/binding subresource writes no managedFields entry at all. So:
  1. a MODIFIED pod whose spec.nodeName went from empty to set is a binding, made by the scheduler;
  2. otherwise the changed fields are looked up in each manager's fieldsV1 set;
  3. "kube-controller-manager" is split by object and subresource: Deployment writes and ReplicaSet spec/metadata
     writes are the Deployment controller's, ReplicaSet status writes and Pod create/delete are the ReplicaSet
     controller's (checked against an audit log, see check_audit.py);
  4. a pod MODIFIED only by gaining deletionTimestamp is the ReplicaSet controller's DELETE; the final DELETED of a
     pod is the kubelet's DELETE with grace period 0 after its containers stopped.
"""
import json

LIST_KEYS = {"conditions": ("type",), "containerStatuses": ("name",), "initContainerStatuses": ("name",),
             "containers": ("name",), "initContainers": ("name",), "env": ("name",), "ownerReferences": ("uid",),
             "podIPs": ("ip",), "hostIPs": ("ip",), "volumes": ("name",), "volumeMounts": ("mountPath",)}
IGNORE = {("f:metadata", "f:resourceVersion"), ("f:metadata", "f:managedFields"), ("f:metadata", "f:generation")}


def kenc(item, keys):
    return "k:" + json.dumps({k: item[k] for k in keys if k in item}, separators=(",", ":"), sort_keys=True)


def flatten(obj, path=(), out=None):
    out = {} if out is None else out
    if isinstance(obj, dict):
        if not obj:
            out[path] = {}
        for k, v in obj.items():
            p = path + ("f:" + k,)
            if p[:2] in IGNORE:
                continue
            flatten(v, p, out)
    elif isinstance(obj, list) and path and path[-1][2:] in LIST_KEYS and all(isinstance(x, dict) for x in obj):
        keys = LIST_KEYS[path[-1][2:]]
        for item in obj:
            flatten(item, path + (kenc(item, keys),), out)
    else:
        out[path] = obj
    return out


def owned(fields, path=()):
    """Paths owned by a manager, from its fieldsV1 tree."""
    res = set()
    for k, v in fields.items():
        if k == ".":
            res.add(path)
            continue
        if k.startswith("k:"):
            k = "k:" + json.dumps(json.loads(k[2:]), separators=(",", ":"), sort_keys=True)
        p = path + (k,)
        if v:
            res |= owned(v, p)
        else:
            res.add(p)
    return res


def changed_paths(old, new):
    a, b = flatten(old or {}), flatten(new)
    return sorted({p for p in a.keys() | b.keys() if a.get(p, None) != b.get(p, None)})


def managers(obj):
    return obj.get("metadata", {}).get("managedFields", []) or []


def split_kcm(kind, sub, op):
    if kind == "Deployment":
        return "deployment-controller"
    if kind == "ReplicaSet":
        return "replicaset-controller" if sub == "status" else "deployment-controller"
    if kind == "Pod":
        return "replicaset-controller"
    return "kube-controller-manager"


def component(manager):
    return {"kubectl-client-side-apply": "kubectl", "kubectl": "kubectl", "kubectl-edit": "kubectl", "kubelet": "kubelet",
            "kube-scheduler": "scheduler"}.get(manager, manager)


def attribute(kind, evtype, old, new):
    """Returns (writer, subresource-or-op label, changed top-level paths)."""
    if evtype == "ADDED":
        ms = [m for m in managers(new) if m.get("operation") in ("Update", "Apply") and not m.get("subresource")]
        m = ms[0]["manager"] if ms else "?"
        w = split_kcm(kind, "", "create") if m == "kube-controller-manager" else component(m)
        return w, "create", []
    if evtype == "DELETED":
        return ("kubelet" if kind == "Pod" else "garbage-collector"), "delete", []
    paths = changed_paths(old, new)
    om, nm = old.get("metadata", {}), new.get("metadata", {})
    if kind == "Pod" and not old.get("spec", {}).get("nodeName") and new.get("spec", {}).get("nodeName"):
        return "scheduler", "binding", paths
    if not om.get("deletionTimestamp") and nm.get("deletionTimestamp"):
        return ("replicaset-controller" if kind == "Pod" else "?"), "delete (graceful)", paths
    if kind == "Pod" and nm.get("deletionTimestamp") and paths and all(p[:2] in (("f:metadata", "f:deletionGracePeriodSeconds"), ("f:metadata", "f:deletionTimestamp")) for p in paths):
        return "kubelet", "delete (grace 0)", paths
    votes = {}
    for m in managers(new):
        own = owned(m.get("fieldsV1", {}))
        hit = [p for p in paths if any(p[:len(o)] == o for o in own)]
        if hit:
            votes[(m["manager"], m.get("subresource", ""))] = len(hit)
    if not votes:  # removed fields: look for the manager entry that changed
        olds = {(m["manager"], m.get("subresource", "")): m for m in managers(old)}
        for m in managers(new):
            k = (m["manager"], m.get("subresource", ""))
            if olds.get(k) != m:
                votes[k] = 1
    if not votes:
        return "?", "update", paths
    (mgr, sub), _ = max(votes.items(), key=lambda kv: kv[1])
    w = split_kcm(kind, sub, "update") if mgr == "kube-controller-manager" else component(mgr)
    return w, ("status" if sub == "status" else "update"), paths
