"""Calls that explain.py makes with and without its @cache line.

    python3 steps.py

With it: the most over all recorded runs and all three rules. Without it: the
sequential search on the first 40 runs of one file, stopped at 300,000 calls.
"""

import glob
import gzip
import json
import os

import explain as X

HERE = os.path.dirname(os.path.abspath(__file__))
CAP = 300_000
cached, plain = X.explain, X.explain.__wrapped__


def runs(path):
    for h in map(json.loads, gzip.open(path, "rt")):
        yield tuple(X.Op(o["p"], {"w": "set", "r": "saw"}[o["kind"]], o["v"] or "café", o["call"], o["ret"]) for o in h["ops"])


def without(ops):
    n = 0

    def count(*args):
        nonlocal n
        n += 1
        if n > CAP:
            raise OverflowError
        return plain(*args)

    X.explain = count
    try:
        X.sequential(ops)
    except OverflowError:
        pass
    finally:
        X.explain = cached
    return n


most = 0
for path in sorted(glob.glob(os.path.join(HERE, "data", "*.jsonl.gz"))):
    for ops in runs(path):
        for rule in (X.linearizable, X.sequential, X.causal):
            cached.cache_clear()
            rule(ops)
            most = max(most, cached.cache_info().misses)
print("with @cache, at most", most)
first = [without(ops) for _, ops in zip(range(40), runs(os.path.join(HERE, "data", "ser-spread-d10-s1.jsonl.gz")))]
print(f"without, over {CAP}: {sum(n > CAP for n in first)} of {len(first)} runs")
