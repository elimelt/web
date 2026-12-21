#!/usr/bin/env python3
"""Copy the kubelet and containerd log lines that analyze.py needs for the benchmark pods
(names starting p5-, p5g-) into small text files, cut to 300 characters per line. Also keeps the
kubelet's "orphaned pod" cleanups of the sandboxes p5bench cri created directly."""
import re, sys
kubelet, containerd, out_k, out_c = sys.argv[1:5]
pat_k = re.compile(r'orphaned pod we had not seen before" podUID="p5cri-|"SyncLoop ADD".*"p5/p5g?-|SyncLoop \(PLEG\): event for pod" pod="p5/p5g?-|MountVolume.SetUp succeeded.*pod="p5/p5g?-')
with open(out_k, "w") as o:
    for line in open(kubelet, errors="replace"):
        if pat_k.search(line):
            o.write(line.rstrip("\n")[:300] + "\n")
# containerd: sandbox lines name the pod; container lines name the sandbox or container id.
ids = set()
pat_name = re.compile(r'name:\\"(p5g?-[^\\]+)\\"')
lines = open(containerd, errors="replace").read().splitlines()
keep = []
for line in lines:
    m = pat_name.search(line)
    if "RunPodSandbox for" in line and m:
        keep.append(line)
        r = re.search(r'returns sandbox id \\"([0-9a-f]{64})', line)
        if r:
            ids.add(r.group(1))
for line in lines:
    if any(k in line for k in ("CreateContainer within sandbox", "StartContainer for")):
        hit = False
        for h in re.findall(r'[0-9a-f]{64}', line):
            if h in ids:
                hit = True
        if hit:
            keep.append(line)
            r = re.search(r'returns container id \\"([0-9a-f]{64})', line)
            if r:
                ids.add(r.group(1))
# second pass for StartContainer/StopContainer lines whose container ids were found late
seen = set(keep)
for line in lines:
    if line in seen:
        continue
    if "StartContainer for" in line and any(h in ids for h in re.findall(r'[0-9a-f]{64}', line)):
        keep.append(line)
keep.sort(key=lambda l: l[6:37])
with open(out_c, "w") as o:
    for line in keep:
        o.write(line[:300] + "\n")
