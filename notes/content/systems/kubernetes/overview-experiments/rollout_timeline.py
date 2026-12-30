"""Reduce one recorded run to what the rollout timeline draws.

Usage: python3 rollout_timeline.py cascade-3.json > ../../../../src/figures/systems/kubernetes/overview/recorded-rollout/data.json
"""
import json, sys

steps = [s for s in json.load(open(sys.argv[1]))["steps"]]
create = [s for s in steps if s["phase"] == "create"]
rollout = [s for s in steps if s["phase"] == "rollout"]
new = next(s["name"] for s in rollout if s["kind"] == "ReplicaSet")
old = next(s["name"] for s in create if s["kind"] == "ReplicaSet")

sizes = {"old": [[0, 3]], "new": []}
for s in rollout:
    if s["kind"] == "ReplicaSet" and s["writer"] == "deployment-controller":
        sizes["new" if s["name"] == new else "old"].append([s["t_ms"], s["state"]["spec"]])

pods = {}
for s in create:
    if s["kind"] == "Pod" and s["op"] == "create":
        pods[s["name"]] = {"set": "old", "created": None, "ready": None, "deleted": None, "gone": None}
for s in rollout:
    if s["kind"] != "Pod":
        continue
    if s["op"] == "create":
        pods[s["name"]] = {"set": "new", "created": s["t_ms"], "ready": None, "deleted": None, "gone": None}
    p = pods[s["name"]]
    if p["set"] == "new" and p["ready"] is None and s["state"]["ready"]:
        p["ready"] = s["t_ms"]
    if p["deleted"] is None and s["state"]["deleting"]:
        p["deleted"] = s["t_ms"]
    if s["gone"]:
        p["gone"] = s["t_ms"]
order = sorted(pods.values(), key=lambda p: (p["set"] == "new", p["deleted"] or 0, p["created"] or 0))
print(json.dumps({"sizes": sizes, "pods": order}))
