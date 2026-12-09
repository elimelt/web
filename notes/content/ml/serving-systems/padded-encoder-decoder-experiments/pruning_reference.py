"""Independent reference for the figure's pruning rule and cost lookup.

Writes quartz-site/plugins/mdx/test/pad-prune.fixture.json, which the
figure's test compares against the TypeScript model. Uses exact rational
arithmetic for the content count and numpy.interp for the cost lookup.

Usage: python pruning_reference.py   (from this directory)
"""
import json, math
from fractions import Fraction
from pathlib import Path
import numpy as np

here = Path(__file__).parent
cost = json.loads((here / "cost_model.json").read_text())["models"]
N, MIN_CUT = 1500, 100


def content(seconds):
    return min(N, math.ceil(Fraction(str(seconds)) * 50))


def plan(seconds, strategy, param):
    c = content(seconds)
    pad = N - c
    if strategy == "fixed":
        after = min(param, pad)
        end = min(param, pad - after)
    elif strategy == "percent":
        keep = min(pad, math.floor(Fraction(param) * pad + Fraction(1, 2)))  # half rounds up
        after = -(-keep // 2)
        end = keep - after
    else:
        after, end = pad, 0
    cut = pad - after - end
    if strategy == "none" or cut < MIN_CUT:
        return dict(content=c, keepAfter=pad, keepEnd=0, cut=0, kept=N, applied=False)
    return dict(content=c, keepAfter=after, keepEnd=end, cut=cut, kept=c + after + end, applied=True)


def encoder_ms(model, T):
    m = cost[model]
    blocks = float(np.interp(T, [0] + m["T"], [0.0] + m["median"]))
    return m["stem"] + blocks


cases = []
clips = [x / 2 for x in range(2, 61, 3)] + [30.0]  # 1, 2.5, 4, ... 29.5, 30 s
for clip in clips:
    cases.append(("none", 0, clip))
    for k in range(0, 251, 30):
        cases.append(("fixed", k, clip))
    for pct in range(0, 51, 5):  # includes half-way roundings
        cases.append(("percent", pct, clip))
rows = []
for strategy, param, clip in cases:
    p = plan(clip, strategy, Fraction(param, 100) if strategy == "percent" else param)
    p.update(strategy=strategy, param=param, clip=clip,
             ms=[round(encoder_ms(m, p["kept"]), 4) for m in ("tiny", "base", "small")])
    rows.append(p)
out = here.parents[3] / "quartz-site/plugins/mdx/test/pad-prune.fixture.json"
out.write_text(json.dumps(rows, separators=(",", ":")) + "\n")
print(len(rows), "cases ->", out)
