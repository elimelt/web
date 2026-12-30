"""Means and ranges over seeds of every comparison in the note.

Usage: python -I collect.py <dir>     reads sweep.jsonl, passes.jsonl and
counts.jsonl there, writes results.json, prints a table.
"""
import json, os, sys

here = sys.argv[1]
load = lambda name: [json.loads(line) for line in open(os.path.join(here, name))]
runs = load("sweep.jsonl") + load("passes.jsonl")
counts = load("counts.jsonl")
SCORES = ("analogy", "semantic", "syntactic", "ws353", "simlex", "acc_noexcl", "top_is_query")


def spread(rows):
    out = dict(seeds=len({r["seed"] for r in rows}))
    assert out["seeds"] == len(rows)
    for s in SCORES:
        if s in rows[0]:
            v = [r[s] for r in rows]
            out[s] = [round(sum(v) / len(v), 4), min(v), max(v)]
    return out


out = dict(skipgram=[], cbow=[], counts=[])
for name, sg in ("skipgram", 1), ("cbow", 0):
    for passes in sorted({r["epochs"] for r in runs}):
        rows = [r for r in runs if (r["sg"], r["window"], r["epochs"]) == (sg, 5, passes)]
        if rows:
            out[name].append(dict(passes=passes, **spread(rows)))
for key in sorted({(r["vectors"], r.get("power")) for r in counts}, key=str):
    out["counts"].append(dict(vectors=key[0], power=key[1], **spread([r for r in counts if (r["vectors"], r.get("power")) == key])))
json.dump(out, open(os.path.join(here, "results.json"), "w"), indent=1)
for name, rows in out.items():
    for r in rows:
        print(name, r)
