"""Attention against the learned fade on the same 10,000 readers, two runs of each.

    python3 compare_nets.py     after attention.py has run for seeds 0 and 1
"""
import json
from pathlib import Path

import numpy as np

rank = {(k, s): np.load(f"/tmp/seqrec-{k}-{s}.npz")["ranks"] for k in ("age", "attention") for s in (0, 1)}
out = {}
for top in (10, 50):
    share = {k: float(np.mean([(rank[k, s] <= top).mean() for s in (0, 1)])) for k in ("age", "attention")}
    d = np.mean([(rank["attention", s] <= top) * 1.0 - (rank["age", s] <= top) for s in (0, 1)], axis=0)
    out[f"top{top}"] = {**{k: round(v, 4) for k, v in share.items()}, "difference": round(float(d.mean()), 4), "plus_minus": round(float(1.96 * d.std() / len(d) ** 0.5), 4)}
Path(__file__).with_name("results-nets.json").write_text(json.dumps(out, indent=1) + "\n")
print(json.dumps(out))
