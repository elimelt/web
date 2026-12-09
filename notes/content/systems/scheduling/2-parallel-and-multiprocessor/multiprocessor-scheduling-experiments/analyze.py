"""Summarizes the raw BSP and migration measurements.

Run from this directory:  python3 -I analyze.py raw > summary.txt
"""
import os
import statistics as st
import sys
from collections import defaultdict

raw = sys.argv[1] if len(sys.argv) > 1 else "raw"


def fields(rest):
    return {k: float(v) for k, v in (kv.split("=") for kv in rest.split())}


def bsp(path, label):
    rows = defaultdict(list)  # (scenario, barrier, program) -> [fields]
    for line in open(path):
        parts = line.split(maxsplit=4)
        if len(parts) < 5 or not parts[4].startswith("wall="):
            continue
        scen, bar, rep, prog, rest = parts
        rows[(scen, bar, prog)].append(fields(rest))
    alone = st.median(r["wall"] for r in rows[("alone", "block", "A")])
    print(f"== {label}: {os.path.basename(path)}")
    print(f"reference: A alone with a sleeping barrier, median wall {alone:.3f} s")
    print(f"{'scenario':9} {'barrier':6} {'prog':4} {'n':>2} {'median s':>9} {'min':>7} {'max':>7} {'x alone':>8} {'cpu s/thr':>9} {'wait s/thr':>10}")
    for (scen, bar, prog), rs in sorted(rows.items()):
        walls = [r["wall"] for r in rs]
        med = st.median(walls)
        nthr = sum(1 for k in rs[0] if k.startswith("cpu"))
        cpu = st.median(sum(r[f"cpu{i}"] for i in range(nthr)) / nthr for r in rs)
        wait = st.median(sum(r[f"wait{i}"] for i in range(nthr)) / nthr for r in rs)
        print(f"{scen:9} {bar:6} {prog:4} {len(rs):>2} {med:9.3f} {min(walls):7.3f} {max(walls):7.3f} {med / alone:8.2f} {cpu:9.3f} {wait:10.3f}")
    print()


def migrate(path):
    rows = defaultdict(list)
    for line in open(path):
        p = line.split()
        if len(p) != 6:
            continue
        rows[(int(p[0]), p[1])].append([float(x) for x in p[2:]])
    print("== cache refill after migration: migrate.txt (ns per 64-byte line; median, [min, max] over reps)")
    print(f"{'bytes':>9} {'pass':6} {'warm A':>18} {'after move':>18} {'warm B':>18} {'flushed':>18} {'refill us':>9}")
    for (size, kind), rs in sorted(rows.items()):
        cols = list(zip(*rs))
        cell = lambda c: f"{st.median(c):6.2f} [{min(c):.2f},{max(c):.2f}]".rjust(18)
        lines = size // 64
        extra = (st.median(cols[1]) - st.median(cols[2])) * lines / 1000
        print(f"{size:9d} {kind:6} {cell(cols[0])} {cell(cols[1])} {cell(cols[2])} {cell(cols[3])} {extra:9.1f}")
    print("refill us: (after move - warm B) x lines, the extra time of the first pass on the new core")


for name, label in (("bsp-1ms.txt", "2,000 supersteps of 1 ms"), ("bsp-10ms.txt", "200 supersteps of 10 ms")):
    path = os.path.join(raw, name)
    if os.path.exists(path) and os.path.getsize(path):
        bsp(path, label)
if os.path.exists(os.path.join(raw, "migrate.txt")):
    migrate(os.path.join(raw, "migrate.txt"))
