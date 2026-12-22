"""Independent reference for the batching figure (PadPacking).

Recomputes, with exact rational arithmetic for the content count and
numpy.interp for the cost lookup, each clip's kept length under fixed-margin
pruning (k = 50, minimum cut 100) and the encoder time of batches that pad
every member to the longest kept length, at Whisper base's measured costs.
It also finds, by brute force over every partition into equal batches, the
minimum total time and padding for small queues. Writes
quartz-site/plugins/mdx/test/pad-packing.fixture.json.

Usage: python packing_reference.py   (from this directory)
"""
import itertools, json, math, random
from fractions import Fraction
from pathlib import Path
import numpy as np

here = Path(__file__).parent
base = json.loads((here / "cost_model.json").read_text())["models"]["base"]
N, K, MIN_CUT = 1500, 50, 100


def content(seconds):
    return min(N, math.ceil(Fraction(str(seconds)) * 50))


def kept(seconds):
    c = content(seconds)
    return c + 2 * K if N - c - 2 * K >= MIN_CUT else N


def encoder_ms(T):
    return base["stem"] + float(np.interp(T, [0] + base["T"], [0.0] + base["median"]))


def batch(durs):
    L = max(kept(d) for d in durs)
    return len(durs) * encoder_ms(L), sum(L - kept(d) for d in durs)


def partitions(items, size):
    """Every way to split items into unordered groups of `size`."""
    if not items:
        yield []
        return
    first, rest = items[0], items[1:]
    for others in itertools.combinations(rest, size - 1):
        group = (first,) + others
        remaining = [x for x in rest if x not in others]
        for p in partitions(remaining, size):
            yield [group] + p


rng = random.Random(5)
cases = []
for c in range(60):
    n, size = rng.choice([(4, 2), (6, 2), (6, 3), (8, 2), (8, 4), (9, 3)])
    durs = [round(rng.uniform(0.5, 30.0), 1) for _ in range(n)]
    idx = list(range(n))
    rng.shuffle(idx)
    some = [idx[i:i + size] for i in range(0, n, size)]
    best_ms = best_pad = float("inf")
    for p in partitions(list(range(n)), size):
        ms = sum(batch([durs[i] for i in g])[0] for g in p)
        pad = sum(batch([durs[i] for i in g])[1] for g in p)
        best_ms, best_pad = min(best_ms, ms), min(best_pad, pad)
    cases.append({
        "durations": durs, "size": size,
        "kept": [kept(d) for d in durs],
        "packing": some,
        "packing_ms": sum(batch([durs[i] for i in g])[0] for g in some),
        "packing_padding": sum(batch([durs[i] for i in g])[1] for g in some),
        "best_ms": best_ms, "best_padding": best_pad,
    })
single = [{"T": T, "ms": encoder_ms(T)} for T in [1, 37, 50, 100, 150, 250, 333, 500, 999, 1000, 1499, 1500]]
out = here.parent.parent.parent.parent / "quartz-site/plugins/mdx/test/pad-packing.fixture.json"
out.write_text(json.dumps({"cases": cases, "single": single}) + "\n")
print(len(cases), "cases ->", out)
