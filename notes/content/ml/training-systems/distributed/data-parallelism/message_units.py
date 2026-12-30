"""Data of the note's message figure, taken from the December 2026 timing runs.

The recorded step is rank 0 of launch 1 with bucket_cap_mb=100, the step whose
backward pass has the median length. Nothing is sent before its last gradient,
so its backward pass is not slowed by messages. Every small tensor is joined to
the matrix that becomes ready with or after it, which leaves 25 pieces.

Run (from notes/):  python3 <this file> <figure folder>/data.json
"""

import gzip
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
run = json.load(gzip.open(os.path.join(HERE, "runs", "timing-s1.r0.json.gz"), "rt"))
fit = json.load(open(os.path.join(HERE, "results-timing.json")))["alpha_beta_fit"]
records = run["records"]["100"]
steps = sorted(records[1 + run["warmup"]:], key=lambda s: s["bwd1"] - s["bwd0"])
step = steps[len(steps) // 2]
order = sorted(range(len(run["bytes"])), key=lambda i: records[0]["ready"][i])

pieces, size = [], 0
for i in order:
    size += run["bytes"][i]
    if run["bytes"][i] > 1e6:
        pieces.append({"name": run["names"][i], "bytes": size, "ready": round((step["ready"][i] - step["bwd0"]) * 1000, 2)})
        size = 0
pieces[-1]["bytes"] += size
pieces[-1]["ready"] = round((step["ready"][order[-1]] - step["bwd0"]) * 1000, 2)
out = {"tokens": run["tokens"], "alpha_ms": fit["alpha_ms"], "GBps": fit["bandwidth_GBps"], "pieces": pieces}
json.dump(out, open(sys.argv[1], "w"), separators=(",", ":"))
