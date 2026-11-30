"""Summarize the outputs of run.sh into results.json (printed to stdout).

  python3 analyze.py OUTDIR > results.json
"""
import collections
import json
import os
import statistics as st
import sys

out = sys.argv[1]


def rows(name):
    path = os.path.join(out, name)
    if not os.path.exists(path):
        return []
    return [json.loads(l) for l in open(path) if l.strip()]


def summary(vals):
    return {"median": round(st.median(vals), 3), "min": round(min(vals), 3), "max": round(max(vals), 3), "n": len(vals)}


res = {"machine": "4-vCPU KVM guest, Intel Xeon family 6 model 173 (Granite Rapids), shared and noisy; timing on cores 2-3 (ws) or core 2 (others)"}

ws = collections.defaultdict(list)
for r in rows("ws.jsonl"):
    ws[r["bytes"]].append(r["ns"])
res["working_set_ns"] = {str(b): summary(v) for b, v in sorted(ws.items())}

stride = collections.defaultdict(list)
for r in rows("stride.jsonl"):
    stride[(r["stride"], r["n"])].append(r["ns"])
res["stride_ns"] = {f"{s}:{n}": summary(v) for (s, n), v in sorted(stride.items())}

amat = collections.defaultdict(list)
for r in rows("amat.jsonl"):
    amat[(r["hot_lines"], r["cold_lines"], r["p_hot"])].append(r["ns"])
res["amat_ns"] = [dict(hot_lines=h, cold_lines=c, p_hot=round(p, 4), **summary(v)) for (h, c, p), v in sorted(amat.items())]

tr = collections.defaultdict(list)
for r in rows("transpose.jsonl"):
    tr[(r["n"], r["pitch"])].append(r["ns_per_elem"])
res["transpose_ns_per_element"] = {f"{n}x{n} pitch {p}": summary(v) for (n, p), v in sorted(tr.items())}

res["three_c"] = rows("py3c.jsonl")
cg = []
path = os.path.join(out, "cachegrind.txt")
if os.path.exists(path):
    for l in open(path):
        name, cfg, refs, miss = l.split()
        cg.append(dict(program=name, d1=cfg, refs=int(refs), misses=int(miss)))
res["cachegrind"] = cg

json.dump(res, sys.stdout, indent=1)
print()
