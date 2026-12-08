"""Summarize the recorded profiles: per-function inclusive and self share, spread across runs.

    python analyze.py PROFILE_DIR
"""
import collections
import math
import pathlib
import re
import statistics
import sys

NAME = re.compile(r"^(.*) \((.*):(\d+)\)$")


def short(frame):
    m = NAME.match(frame)
    return m.group(1) if m else frame


def load(path):
    stacks = collections.Counter()
    for line in path.read_text().splitlines():
        stack, n = line.rsplit(" ", 1)
        stacks[tuple(short(f) for f in stack.split(";"))] += int(n)
    return stacks


def shares(stacks):
    total = sum(stacks.values())
    inc, slf = collections.Counter(), collections.Counter()
    for st, n in stacks.items():
        for f in set(st):
            inc[f] += n
        slf[st[-1]] += n
    return total, {f: v / total for f, v in inc.items()}, {f: v / total for f, v in slf.items()}


def main():
    d = pathlib.Path(sys.argv[1])
    runs = collections.defaultdict(list)
    for p in sorted(d.glob("r*_*.txt")):
        rate = int(p.stem[1:].split("_")[0])
        runs[rate].append(shares(load(p)))
    ref = runs[1000]
    meaninc = collections.Counter()
    for _, inc, _ in ref:
        for f, v in inc.items():
            meaninc[f] += v / len(ref)
    meanself = collections.Counter()
    for _, _, s in ref:
        for f, v in s.items():
            meanself[f] += v / len(ref)
    print("top inclusive (1000 Hz mean):")
    for f, v in meaninc.most_common(25):
        print(f"  {v*100:6.2f}%  self {meanself[f]*100:5.2f}%  {f}")
    print("top self (1000 Hz mean):")
    for f, v in meanself.most_common(12):
        print(f"  {v*100:6.2f}%  {f}")
    picks = [f for f, _ in meanself.most_common(6)]
    for rate in sorted(runs):
        ns = [t for t, _, _ in runs[rate]]
        print(f"rate {rate}: samples {ns}")
        for f in picks:
            vals = [s.get(f, 0) * 100 for _, _, s in runs[rate]]
            p = meanself[f]
            n = statistics.mean(ns)
            se = math.sqrt(p * (1 - p) / n) * 100
            print(f"   self {f:40s} runs {' '.join(f'{v:5.1f}' for v in vals)}  sd {statistics.stdev(vals):4.2f}  binomSE {se:4.2f}")
        # distinct leaf functions seen, and functions with >=1% self at 1000 Hz missing
        seen = [len([f for f, v in s.items() if v > 0]) for _, _, s in runs[rate]]
        print(f"   distinct leaf functions per run: {seen}")


if __name__ == "__main__":
    main()
