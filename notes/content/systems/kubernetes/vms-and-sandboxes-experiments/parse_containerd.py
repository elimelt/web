#!/usr/bin/env python3
"""Attach CRI call timings from the containerd log to startup.py records.

  python3 parse_containerd.py startup.jsonl /var/log/k8s-node/containerd.log > startup-cri.jsonl

For each pod (matched by name and uid) it finds, in containerd's log, the
start and the "returns" line of RunPodSandbox, CreateContainer and
StartContainer, and adds them in seconds since the client's POST:
sandbox_start, sandbox_end, create_start, create_end, start_start, start_end.
"""
import json
import re
import sys
from datetime import datetime, timezone

TS = re.compile(r'^time="([^"]+)"')


def wall(line):
    s = TS.match(line).group(1)
    # 2026-12-21T00:24:25.887887802Z -> microsecond precision for datetime
    head, frac = s[:-1].split(".")
    dt = datetime.strptime(head, "%Y-%m-%dT%H:%M:%S").replace(tzinfo=timezone.utc)
    return dt.timestamp() + float("0." + frac)


def main():
    recs = [json.loads(l) for l in open(sys.argv[1])]
    lines = open(sys.argv[2], errors="replace").read().splitlines()
    by_uid = {r["uid"]: r for r in recs}
    sandbox_of = {}
    container_of = {}
    for ln in lines:
        if not ln.startswith('time="'):
            continue
        if "RunPodSandbox for" in ln:
            m = re.search(r'uid:\\"([0-9a-f-]+)\\"', ln)
            if not m or m.group(1) not in by_uid:
                continue
            r = by_uid[m.group(1)]
            if "returns sandbox id" in ln:
                r["sandbox_end_wall"] = wall(ln)
                sid = re.search(r'returns sandbox id \\"([0-9a-f]+)\\"', ln).group(1)
                sandbox_of[sid] = r
            elif "level=info" in ln:
                r["sandbox_start_wall"] = wall(ln)
        elif "CreateContainer within sandbox" in ln:
            sid = re.search(r'sandbox \\"([0-9a-f]+)\\"', ln).group(1)
            r = sandbox_of.get(sid)
            if not r:
                continue
            if "returns container id" in ln:
                r["create_end_wall"] = wall(ln)
                cid = re.search(r'returns container id \\"([0-9a-f]+)\\"', ln).group(1)
                container_of[cid] = r
            else:
                r["create_start_wall"] = wall(ln)
        elif 'StartContainer for \\"' in ln:
            cid = re.search(r'StartContainer for \\"([0-9a-f]+)\\"', ln).group(1)
            r = container_of.get(cid)
            if not r:
                continue
            if "returns successfully" in ln:
                r["start_end_wall"] = wall(ln)
            else:
                r["start_start_wall"] = wall(ln)
    for r in recs:
        for k in ("sandbox_start", "sandbox_end", "create_start", "create_end", "start_start", "start_end"):
            w = r.pop(k + "_wall", None)
            if w is not None:
                r[k] = round(w - r["post_wall"], 6)
        print(json.dumps(r))


if __name__ == "__main__":
    main()
