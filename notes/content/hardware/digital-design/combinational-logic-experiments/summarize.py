"""Summarize adders.jsonl and majority.jsonl from run.py into a text table.

Usage: python summarize.py DIR   (the directory holding the two .jsonl files)
"""
import collections, json, os, sys

d = sys.argv[1]
rows = [json.loads(l) for l in open(os.path.join(d, "adders.jsonl"))]
by = collections.defaultdict(list)
for r in rows:
    by[(r["arch"], r["W"], r["flow"])].append(r)
same = all(len({json.dumps([r["cells"], r["transistors"], r["depth"]]) for r in v}) == 1 for v in by.values())
eq = [r["equiv_to_plus"] for r in rows if "equiv_to_plus" in r]
print(f"{len(rows)} runs; repeats identical: {same}; proved equivalent to a + b: {sum(eq)}/{len(eq)}")
archs = list(dict.fromkeys(r["arch"] for r in rows))
widths = sorted({r["W"] for r in rows})
for flow in dict.fromkeys(r["flow"] for r in rows):
    print(f"\nflow {flow}: gates / transistors (stat -tech cmos) / depth in gates (ltp -noff)")
    print(f"{'arch':<12}" + "".join(f"{W:>17}" for W in widths))
    for a in archs:
        cells = [by[(a, W, flow)][0] for W in widths]
        print(f"{a:<12}" + "".join(f"{c['gates']:>7}/{c['transistors']:>5}/{c['depth']:>3}" for c in cells))
    print("cell types at 64 bits:")
    for a in archs:
        c = by[(a, 64, flow)][0]["cells"]
        print(f"  {a:<12}" + " ".join(f"{k} {v}" for k, v in sorted(c.items())))
print("\nmajority, canonical SOP: gate set / cells / transistors / depth")
for l in open(os.path.join(d, "majority.jsonl")):
    r = json.loads(l)
    print(f"  {r['gate_set']:<11} {' '.join(f'{k} {v}' for k, v in sorted(r['cells'].items())):<26} {r['transistors']:>3} {r['depth']:>2}")
