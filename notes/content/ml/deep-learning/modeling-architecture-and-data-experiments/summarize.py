"""Reads learning_curves.jsonl and writes what the note and its figure print.

    python summarize.py learning_curves.jsonl > learning_curves.json

"Times as many" is read sideways: the number of digits at which the other
network's curve passes the same error, by straight lines between points on log
axes, with an 80% range from drawing the five seeds again 2,000 times.
"""
import collections, json, sys

import numpy as np

runs = [json.loads(l) for l in open(sys.argv[1])]
cells = collections.defaultdict(dict)  # (kind, shuffled, n) -> rate -> runs by seed
for r in runs:
    cells[r["kind"], r["shuffled"], r["n"]].setdefault(r["rate"], {})[r["seed"]] = r
best = {k: min(v, key=lambda rate: np.mean([r["valid"] for r in v[rate].values()])) for k, v in cells.items()}
rows = {k: [r["test"] for _, r in sorted(v[best[k]].items())] for k, v in cells.items()}
assert all(len(by_seed) == 5 for v in cells.values() for by_seed in v.values()), "unfinished"
sizes = sorted({n for *_, n in rows})
rng = np.random.default_rng(0)


def crossing(curve, target):
    """Digits at which an error curve comes down to target, or None outside its range."""
    e, t, x = np.log(curve), np.log(target), np.log(sizes)
    for i in range(len(e) - 1):
        if e[i] >= t >= e[i + 1]:
            return float(np.exp(x[i] + (e[i] - t) / (e[i] - e[i + 1]) * (x[i + 1] - x[i])))
    return None


def curve(kind, shuffled, draw=False):
    pick = lambda v: np.mean(rng.choice(v, len(v))) if draw else np.mean(v)
    return np.array([pick(rows[kind, shuffled, n]) for n in sizes])


def times(few, many, shuffled):
    """At each size of `few`, how many times as many digits `many` needs for the same error."""
    out = {}
    for i, n in enumerate(sizes):
        mid = crossing(curve(many, shuffled), curve(few, shuffled)[i])
        if mid is None or mid < sizes[0] * 1.001:
            continue
        draws = [crossing(curve(many, shuffled, True), curve(few, shuffled, True)[i]) for _ in range(2000)]
        draws = [d if d is not None else np.inf for d in draws]
        lo, hi = (float(np.quantile(draws, q, method="nearest")) / n for q in (.1, .9))
        out[n] = dict(times=mid / n, low80=lo, high80=hi if np.isfinite(hi) else None)
    return out


points = [dict(kind=k, shuffled=s, n=n, error=float(np.mean(v)), low=min(v), high=max(v), seeds=len(v)) for (k, s, n), v in sorted(rows.items())]
kinds = {k for k, *_ in rows}
print(json.dumps(dict(
    sizes=sizes, points=points,
    full_needs=times("conv", "full", False),
    full_needs_unpooled=times("conv-stride", "full", False),
    conv_needs_shuffled=times("full", "conv", True),
    unpooled_needs_shuffled=times("full", "conv-stride", True),
    big_needs=times("conv", "full-4x", False) if "full-4x" in kinds else None,
    rates={f"{k} {'shuffled' if s else 'plain'} {n}": best[k, s, n] for k, s, n in sorted(rows)},
), indent=1))
