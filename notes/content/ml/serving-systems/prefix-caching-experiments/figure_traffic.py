"""Data for the RealTraffic figure: 36 consecutive requests from three traces.

The window is the first 36 requests after one hour of each two-hour trace, so
the cache has an hour of traffic behind it. For each request: its prompt length
and the tokens an LRU cache of 2^k GiB would have reused, k = 3..13.
"""
import json, os
import numpy as np
from measure_traces import HERE, KIB_PER_TOKEN, hit_blocks, lru_distances
from traces import load

GIB = [2 ** k for k in range(3, 14)]
OUT = os.path.join(HERE, "../../../../src/figures/ml/serving-systems/prefix-caching/real-traffic/data.json")
data = dict(gib=GIB, traces=[])
for name in ("bailian-chat", "bailian-coder", "bailian-api"):
    tr = load(name)
    size = tr["size"]
    dist = lru_distances(tr["blocks"], tr["start"], tr["distinct"])
    hits = np.stack([hit_blocks(dist, tr["start"], tr["inp"], size, g * 2 ** 20 // (KIB_PER_TOKEN * size)) * size for g in GIB], 1)
    ceiling = hit_blocks(dist, tr["start"], tr["inp"], size, 1 << 60) * size
    warm = tr["t"] >= 3600
    a = int(np.argmax(warm))
    tokens = tr["inp"][warm].sum()
    data["traces"].append(dict(
        name=name, seconds=round(float(tr["t"][a + 35] - tr["t"][a]), 1),
        share=[round(float(hits[warm, k].sum() / tokens), 4) for k in range(len(GIB))], ceiling=round(float(ceiling[warm].sum() / tokens), 4),
        rows=[[int(tr["inp"][r])] + [int(h) for h in hits[r]] for r in range(a, a + 36)]))
    print(name, data["traces"][-1]["share"], data["traces"][-1]["ceiling"], data["traces"][-1]["seconds"], sorted(r[0] for r in data["traces"][-1]["rows"])[-6:])
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(data, open(OUT, "w"), separators=(",", ":"))
