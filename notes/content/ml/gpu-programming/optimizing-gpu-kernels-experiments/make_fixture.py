"""Writes the reference cases that the WarpAccess figure's model is tested
against (quartz-site/plugins/mdx/test/warp-access.fixture.json), computed
with warp_rules.py, which shares no code with the figure.

Run: python3 make_fixture.py ../../../../quartz-site/plugins/mdx/test/warp-access.fixture.json
"""
import json
import sys

import numpy as np

from reduction_counts import step_accesses
from warp_rules import sectors, wavefronts

lanes = np.arange(32)
full = np.ones((1, 32), dtype=bool)
out = {"stride": [], "tile": [], "random": [], "reduction": []}

for stride in range(1, 33):
    for offset in range(32):
        words = offset + stride * lanes
        b = (words * 4)[None, :]
        segs = len(np.unique(words * 4 // 128))
        out["stride"].append([stride, offset, int(sectors(b, full)[0]), segs])

for pitch in range(32, 37):
    out["tile"].append([pitch, "row", int(wavefronts(lanes[None, :], full)[0])])
    out["tile"].append([pitch, "col", int(wavefronts((lanes * pitch)[None, :], full)[0])])

rng = np.random.default_rng(20261208)
for i in range(300):
    span = int(rng.choice([64, 256, 2048]))
    words = rng.integers(0, span, 32)
    if i % 3 == 0:  # repeated words exercise the broadcast rule
        words = words[rng.integers(0, 8, 32)]
    act = rng.random(32) < rng.choice([1.0, 0.7, 0.3])
    if not act.any():
        act[rng.integers(0, 32)] = True
    out["random"].append({
        "words": [int(w) if a else None for w, a in zip(words, act)],
        "sectors": int(sectors((words * 4)[None, :], act[None, :])[0]),
        "wavefronts": int(wavefronts(words[None, :], act[None, :])[0]),
    })

for kernel in (1, 2, 3):
    for step in range(1, 8):
        s = 64 >> (step - 1) if kernel == 3 else 1 << (step - 1)
        act, a, _ = step_accesses(kernel, s)
        w0 = act[:32]
        warps = int(act.reshape(4, 32).any(axis=1).sum())
        wf = int(wavefronts(a[:32][None, :], w0[None, :])[0]) if w0.any() else 0
        out["reduction"].append([kernel, step, s, int(w0.sum()), warps, wf])

with open(sys.argv[1], "w") as f:
    json.dump(out, f, separators=(",", ":"))
print({k: len(v) for k, v in out.items()})
