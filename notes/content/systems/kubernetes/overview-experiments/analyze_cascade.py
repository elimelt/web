"""Turn a recorded watch stream (run_cascade.py) into the ordered write sequence the figure replays.

Usage: python3 analyze_cascade.py RAW.jsonl OUT.json
Every write to the Deployment, its ReplicaSets and its Pods, in resourceVersion order (etcd's global revision),
with the writer (attribute.py), the receipt time relative to the first write of its phase, the fields that
changed, and a compact copy of the object's state after the write. Events are counted, not replayed.
"""
import json, sys
from collections import Counter
from attribute import attribute

KIND = {"pods": "Pod", "replicasets": "ReplicaSet", "deployments": "Deployment", "events": "Event"}


def compact(kind, o):
    md, sp, st = o["metadata"], o.get("spec", {}), o.get("status", {})
    ann = md.get("annotations", {})
    if kind == "Deployment":
        return {"gen": md.get("generation"), "og": st.get("observedGeneration", 0), "rev": ann.get("deployment.kubernetes.io/revision"),
                "replicas": st.get("replicas", 0), "updated": st.get("updatedReplicas", 0), "ready": st.get("readyReplicas", 0),
                "available": st.get("availableReplicas", 0), "unavailable": st.get("unavailableReplicas", 0),
                "terminating": st.get("terminatingReplicas", 0)}
    if kind == "ReplicaSet":
        return {"hash": md["labels"].get("pod-template-hash"), "rev": ann.get("deployment.kubernetes.io/revision"),
                "spec": sp.get("replicas", 0), "replicas": st.get("replicas", 0), "ready": st.get("readyReplicas", 0),
                "available": st.get("availableReplicas", 0), "og": st.get("observedGeneration", 0),
                "terminating": st.get("terminatingReplicas", 0)}
    conds = {c["type"]: c["status"] for c in st.get("conditions", [])}
    cs = (st.get("containerStatuses") or [{}])[0].get("state", {})
    return {"hash": md["labels"].get("pod-template-hash"), "gen": md.get("generation"), "og": st.get("observedGeneration", 0),
            "node": bool(sp.get("nodeName")), "phase": st.get("phase"),
            "scheduled": conds.get("PodScheduled") == "True", "sandbox": conds.get("PodReadyToStartContainers") == "True",
            "ip": bool(st.get("podIP")), "ready": conds.get("Ready") == "True",
            "container": next(iter(cs), None), "deleting": bool(md.get("deletionTimestamp"))}


def short(kind, o):
    n = o["metadata"]["name"]
    return n if kind == "Deployment" else n[len("web-"):] if n.startswith("web-") else n


def describe(kind, op, old, new):
    if op == "create":
        return "created" + (f" with spec.replicas {new['spec']}" if kind == "ReplicaSet" else "")
    if op == "delete":
        return "removed from etcd"
    if op == "delete (grace 0)":
        return "deletionGracePeriodSeconds → 0"
    parts = []
    for k, v in new.items():
        ov = (old or {}).get(k)
        if ov != v:
            parts.append(f"{k} {ov if ov is not None else '-'} → {v}")
    return ", ".join(parts) if parts else "no change to the tracked fields"


def analyze(path):
    rows = [json.loads(l) for l in open(path)]
    marks = sorted((r["t_ns"], r["mark"]) for r in rows if "mark" in r)
    evs = sorted((r for r in rows if "obj" in r), key=lambda r: int(r["obj"]["metadata"]["resourceVersion"]))
    def phase_of(t):
        ph = None
        for tm, name in marks:
            if t >= tm and name.startswith("apply-"):
                ph = "create" if name == "apply-v1" else "rollout"
        return ph
    last, steps, events = {}, [], []
    for r in evs:
        kind = KIND[r["res"]]
        o = r["obj"]
        rv = int(o["metadata"]["resourceVersion"])
        ph = phase_of(r["t_ns"])
        if kind == "Event":
            if r["type"] == "ADDED" or r["type"] == "MODIFIED":
                src = o.get("reportingComponent") or o.get("source", {}).get("component", "")
                events.append({"rv": rv, "t_ns": r["t_ns"], "phase": ph, "type": r["type"], "reason": o.get("reason"), "source": src,
                               "object": o["involvedObject"]["kind"], "count": o.get("count", 1)})
            continue
        key = (kind, o["metadata"]["name"])
        writer, op, paths = attribute(kind, r["type"], last.get(key), o)
        if op == "status" and kind != "Pod":
            op = "status"
        old = compact(kind, last[key]) if key in last else None
        new = compact(kind, o)
        steps.append({"rv": rv, "t_ns": r["t_ns"], "phase": ph, "writer": writer, "kind": kind, "name": short(kind, o),
                      "op": op, "change": describe(kind, op if r["type"] != "DELETED" else "delete", old, new),
                      "paths": sorted({".".join(x[2:] for x in p[:2]) for p in paths}), "state": new, "gone": r["type"] == "DELETED"})
        last[key] = o if r["type"] != "DELETED" else last.get(key)
        if r["type"] == "DELETED":
            last.pop(key, None)
    t0 = {}
    for s in steps:
        t0.setdefault(s["phase"], s["t_ns"])
    for s in steps:
        s["t_ms"] = round((s["t_ns"] - t0[s["phase"]]) / 1e6, 1)
    for e in events:
        e["t_ms"] = round((e["t_ns"] - t0.get(e["phase"], e["t_ns"])) / 1e6, 1) if e["phase"] else None
    # receipt order vs etcd order: watches on different connections may deliver slightly out of order
    inversions = sum(1 for a, b in zip(steps, steps[1:]) if b["t_ns"] < a["t_ns"])
    summary = {}
    for ph in ("create", "rollout"):
        ss = [s for s in steps if s["phase"] == ph]
        ee = [e for e in events if e["phase"] == ph]
        summary[ph] = {"writes": len(ss), "by_writer": dict(Counter(s["writer"] for s in ss)),
                       "by_writer_kind": dict(Counter(f"{s['writer']}:{s['kind']}" for s in ss)),
                       "duration_ms": ss[-1]["t_ms"] if ss else None,
                       "events": len(ee), "events_by_source": dict(Counter(f"{e['source']}:{e['reason']}" for e in ee))}
    for s in steps:
        del s["t_ns"]
    for e in events:
        del e["t_ns"]
    return {"source": path.split("/")[-1], "steps": steps, "events": events, "summary": summary, "receipt_inversions": inversions}


if __name__ == "__main__":
    res = analyze(sys.argv[1])
    json.dump(res, open(sys.argv[2], "w"), indent=None, separators=(",", ":"))
    print(json.dumps(res["summary"], indent=1), "inversions", res["receipt_inversions"])
