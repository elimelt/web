"""Summarizes the build-DAG experiment for the note.

    python3 analyze.py RAW_DIR > summary.txt

RAW_DIR holds, for each project P in (zstd, lz4): P-graph.json (dag.py on
the three -j1 logs), P-sched.json (listsched.py on that graph), and the -j2
runs P-j2-n111-wall.txt / P-j2-n113-wall.txt with their logs P-j2-*-<i>.log.
"""

import json
import os
import statistics
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # listsched.py, also under python3 -I
from listsched import list_schedule, bottom_level, topo


def rng(xs, k=1000, d=1):
    xs = [x / k for x in xs]
    return f"{statistics.median(xs):.{d}f} ({min(xs):.{d}f}-{max(xs):.{d}f})"


def logsum(path):
    s = 0
    with open(path) as fh:
        for line in fh:
            if not line.startswith("#"):
                a, b = line.split("\t")[:2]
                s += int(b) - int(a)
    return s


def main():
    raw = sys.argv[1]
    for proj in ("zstd", "lz4"):
        g = json.load(open(os.path.join(raw, f"{proj}-graph.json")))
        s = json.load(open(os.path.join(raw, f"{proj}-sched.json")))
        runs = s["runs"]
        print(f"== {proj}")
        print(f"statements {s['statements']}, commands {s['commands']}, command dependencies {s['command_dependencies']}")
        print(f"depth (commands on longest chain) {s['depth_commands']}, width (max antichain) {s['width_antichain']}, commands per level {s['commands_per_level']}")
        print("commands by rule (count, median total ms):", s["by_rule"])
        W = [r["W_ms"] for r in runs]
        L = [r["L_ms"] for r in runs]
        print(f"W s: {rng(W)}   L s: {rng(L, d=2)}   W/L: {rng([w / l for w, l in zip(W, L)], 1)}")
        print("critical paths:", [" -> ".join(x.rsplit('/', 1)[-1] for x in r["critical_path"]) for r in runs])
        names = ["manifest", "edge-count", "duration", "random_min", "random_median", "random_max"]
        print("p  " + "  ".join(f"{n:>18}" for n in ["lower", *names, "graham"]))
        for i in range(8):
            row = [rng([r["lower_bound"][i] for r in runs])]
            row += [rng([r["makespan"][n][i] for r in runs]) for n in names]
            row += [rng([r["graham_bound"][i] for r in runs])]
            print(f"{i + 1}  " + "  ".join(f"{c:>18}" for c in row))
        print("ratio to lower bound (median over runs):")
        for n in ["manifest", "edge-count", "duration", "random_median", "random_max"]:
            print(f"  {n:>14}", [round(statistics.median(r["makespan"][n][i] / r["lower_bound"][i] for r in runs), 3) for i in range(8)])
        # -j2 checks
        for ver, rule in (("n111", "manifest"), ("n113", "edge-count")):
            wall = [int(x) for x in open(os.path.join(raw, f"{proj}-j2-{ver}-wall.txt")).read().split()]
            sim = [r["makespan"][rule][1] for r in runs]
            sums = [logsum(os.path.join(raw, f"{proj}-j2-{ver}-{i}.log")) for i in range(1, len(wall) + 1)]
            print(f"-j2 Ninja {ver}: wall s {rng(wall)}; simulated p=2 {rule} s {rng(sim)}; sum of command times at -j2 s {rng(sums)} vs W {rng(W)}")
        j1 = [int(x) for x in open(os.path.join(raw, f"{proj}-j1-wall.txt")).read().split()]
        print(f"-j1 wall s {rng(j1)} vs W {rng(W)}")
        print()


if __name__ == "__main__":
    main()
