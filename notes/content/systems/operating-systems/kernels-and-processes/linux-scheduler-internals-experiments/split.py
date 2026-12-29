"""How often is a woken task stopped before its work is done?

  python3 split.py > split.txt

Counted in the recordings: of the wakeups of the probe (0.5 ms of work), those
in which one of the two hogs ran between its first run and its going to sleep.
"""
import glob
import gzip
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))


def count(pattern):
    wakeups = split = 0
    for path in sorted(glob.glob(os.path.join(HERE, "logs", pattern))):
        with gzip.open(path, "rt") as f:
            R = [json.loads(line) for line in f]
        working = stopped = False
        for r in R:
            if r["run"] == "p":
                if r["woke"]:
                    wakeups += working
                    split += stopped
                    working, stopped = True, False
            elif working and not r["tasks"]["p"]["asleep"]:
                stopped = True
    return wakeups, split


for name in ("0.1ms", "default"):
    n, s = count(f"probe-{name}-cpu?.jsonl.gz")
    print(f"slice {name}: {n} wakeups, {s} stopped midway, {100 * s / n:.1f}%")
