"""Reduce a RequestResponse audit log to one line per write: user, verb, resource, name, response code and the
resourceVersion of the object in the response. Usage: python3 trim_audit.py AUDIT.log > audit-cp9.jsonl"""
import json, sys
for l in open(sys.argv[1]):
    a = json.loads(l); o = a["objectRef"]
    if o.get("namespace") != "p1":
        continue
    ro = a.get("responseObject") or {}
    print(json.dumps({"t": a["stageTimestamp"], "user": a["user"]["username"], "verb": a["verb"],
                      "resource": o["resource"] + ("/" + o["subresource"] if o.get("subresource") else ""), "name": o.get("name"),
                      "code": a["responseStatus"]["code"], "rv": (ro.get("metadata") or {}).get("resourceVersion")}, separators=(",", ":")))
