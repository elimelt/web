# Per-region randomization from 20,000 runs: which address bits vary,
# per-bit P(1), and how many distinct values the pairwise differences take.
import json, sys, collections
NAMES = ["main (text)", "brk (heap)", "stack local", "argv", "anon mmap", "printf (libc)", "vDSO", "64 MiB malloc"]
out = {}
for binname in ["probe_pie", "probe_nopie"]:
    rows = [[int(x, 16) for x in l.split()] for l in open(f"samples_{binname}.txt")]
    n = len(rows); regions = []
    for j, name in enumerate(NAMES):
        vals = [r[j] for r in rows]
        p1 = [sum((v >> b) & 1 for v in vals) / n for b in range(48)]
        varying = [b for b in range(48) if 0 < p1[b] < 1]
        regions.append({"name": name, "example": hex(vals[0]), "p1": [round(x, 4) for x in p1],
                        "varying_bits": len(varying), "low": min(varying) if varying else None,
                        "high": max(varying) if varying else None, "distinct": len(set(vals))})
    diffs = {}
    for a in range(len(NAMES)):
        for b in range(a + 1, len(NAMES)):
            d = collections.Counter(r[b] - r[a] for r in rows)
            diffs[f"{a}-{b}"] = len(d)
    out[binname] = {"n": n, "regions": regions, "diff_distinct": diffs}
    print(binname, n)
    for r in regions: print(f"  {r['name']:14s} varying={r['varying_bits']:2d} bits {r['low']}..{r['high']} distinct={r['distinct']}")
    for k, v in diffs.items():
        if v < 50: a, b = map(int, k.split('-')); print(f"  {NAMES[b]} - {NAMES[a]}: {v} distinct")
json.dump(out, open("analysis.json", "w"))
