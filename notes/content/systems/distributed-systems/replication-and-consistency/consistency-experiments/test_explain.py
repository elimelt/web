"""Checks explain.py against three independent references.

    python3 test_explain.py

1. checkers.py (memoized searches, themselves checked against Porcupine) on
   every recorded history in data/.
2. bruteforce.py (all permutations) on random histories of up to 7 operations.
3. first_run.py: the order in its last line is the one it finds. (The verdicts
   on the three runs in the figures come from explain.py, in pick_runs.py.)
"""

import glob
import gzip
import json
import os
import random
import subprocess
import sys

import explain as X

HERE = os.environ.get("CONSISTENCY_DATA", os.path.dirname(os.path.abspath(__file__)))
CODE = os.path.dirname(os.path.abspath(__file__))
sys.path.append(HERE)
import bruteforce  # noqa: E402
import checkers  # noqa: E402
from validate import random_history  # noqa: E402


def verdict(ops):
    X.explain.cache_clear()
    ops = tuple(X.Op(o["p"], {"w": "set", "r": "saw"}[o["kind"]], o["v"] or "café", o["call"], o["ret"]) for o in ops)
    for op in ops:  # every witness is an order of the operations it should hold
        assert op.start <= op.end
    lin, seq, cau = X.linearizable(ops), X.sequential(ops), X.causal(ops)
    for order in (lin, seq):
        assert order is None or sorted(order, key=str) == sorted(ops, key=str)
    return {"linearizable": lin is not None, "sequential": seq is not None, "causal": all(v is not None for v in cau)}


def main():
    rng = random.Random(7)
    n = 0
    while n < 1500:
        h = random_history(rng, rng.choice([2, 3]), 3)
        if len(h) > 7:
            continue
        n += 1
        assert verdict(h) == {k: getattr(bruteforce, k)(h) for k in ("linearizable", "sequential", "causal")}, h
    print(f"brute force agrees on {n} random histories")

    out = subprocess.run([sys.executable, os.path.join(CODE, "first_run.py")], capture_output=True, text=True, check=True).stdout
    assert open(os.path.join(CODE, "first_run.py")).read().endswith(f"# {out}"), out
    print("first_run.py prints what it says")

    n = 0
    table = {}
    for path in sorted(glob.glob(os.path.join(HERE, "data", "*.jsonl.gz"))):
        for line in gzip.open(path, "rt"):
            h = json.loads(line)
            v = verdict(h["ops"])
            assert v == checkers.classify(h["ops"], h["init"]), (h["run"], h["index"])
            row = table.setdefault(h["run"].rsplit("-", 1)[0], [0, 0, 0, 0])
            row[0] += 1
            for i, k in enumerate(("linearizable", "sequential", "causal")):
                row[i + 1] += v[k]
            n += 1
    print(f"checkers.py agrees on {n} recorded histories")
    print("runs explained: of, with the clock, in each client's order, one order each")
    for k, row in sorted(table.items()):
        print(f"  {k:16s} {row}")


if __name__ == "__main__":
    main()
