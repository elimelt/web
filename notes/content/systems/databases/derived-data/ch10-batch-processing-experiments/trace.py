"""Reference values computed with mr.py's partitioner, sort order and merge:
Hadoop's hash of each key in the eight-flight sample, every stage of that
sample's join, and the carrier join's reducer loads at R = 4. The figure's test
checks the TypeScript partitioner and loads against them.

Usage: python -I trace.py figure.json figure-trace.json
"""
import heapq, json, operator, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mr import hash_partition, text_hash

fig = json.load(open(sys.argv[1]))
R = 4
KEY = operator.itemgetter(0, 1)
out = {"R": R, "hash": {}, "modes": {}}
for mode in ("tailnum", "carrier"):
    flights = [(s[mode], 1, f"F{i}") for i, s in enumerate(fig["sample"])]
    dims = [(d["key"], 0, f"D:{d['key']}") for d in fig["dims"][mode]]
    splits = [flights[:4], flights[4:], dims]
    maps = []
    for recs in splits:
        parts = [[] for _ in range(R)]
        for r in recs:
            parts[hash_partition(r[0], R)].append(list(r))
        for p in parts:
            p.sort(key=KEY)
        maps.append(parts)
    reducers, outputs = [], []
    for p in range(R):
        merged = list(heapq.merge(*[m[p] for m in maps], key=KEY))
        reducers.append(merged)
        cur, dim, o = None, None, []
        for k, tag, rid in merged:
            if k != cur:
                cur, dim = k, None
            if tag == 0:
                dim = rid
            elif dim is not None:
                o.append([rid, dim])
        outputs.append(o)
    out["modes"][mode] = {"maps": maps, "reducers": reducers, "outputs": outputs}
    for k, _, _ in flights + dims:
        out["hash"][k] = text_hash(k)
# Full-data loads of the carrier join at R = 4 from the histogram, plus the airline rows.
loads = [0] * R
for k, n in fig["carrier_hist"].items():
    loads[hash_partition(k, R)] += n + 1
out["carrier_loads_r4"] = loads
json.dump(out, open(sys.argv[2], "w"))
