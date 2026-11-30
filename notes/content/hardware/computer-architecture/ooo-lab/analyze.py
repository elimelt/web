#!/usr/bin/env python3
"""Summarizes results.jsonl from ooo_bench into summary.json and prints tables.

ILP kernels: cycles per instruction, with the clock taken from the dependent
add chain (one cycle per add). Window sweeps: the median time per iteration
at each filler count n, the low plateau (median over the smallest quarter of
n), the high plateau (median over the largest eighth), and the step: the
first n whose median and the next two medians all exceed the midpoint
between the plateaus (none if the high plateau is under 1.5 times the low).

Usage: python3 analyze.py summary.json results.jsonl [results-pass2.jsonl ...]
Each results file is summarized separately, as one pass.
"""

import collections
import json
import statistics as st
import sys


def main():
    passes = []
    for path in sys.argv[2:]:
        print(f"== {path}")
        s = summarize([json.loads(line) for line in open(path)])
        s["file"] = path.rsplit("/", 1)[-1]
        passes.append(s)
    json.dump({"passes": passes}, open(sys.argv[1], "w"), indent=1)


def summarize(rows):
    out = {}

    ilp = collections.defaultdict(list)
    for r in rows:
        if r["mode"] == "ilp":
            ilp[r["kernel"]].append(r["ns_per_instr"])
    clock = [1 / x for x in ilp["add_dep"]]
    ghz = st.median(clock)
    out["clock_ghz"] = {"median": round(ghz, 3), "min": round(min(clock), 3), "max": round(max(clock), 3)}
    out["ilp"] = {}
    print(f"clock from add chain: {ghz:.3f} GHz ({min(clock):.3f} to {max(clock):.3f})")
    print(f"{'kernel':14} cycles/instr (min to max)  IPC")
    for k, v in ilp.items():
        c = [x * ghz for x in v]
        med = st.median(c)
        out["ilp"][k] = {"cycles_per_instr": round(med, 3), "min": round(min(c), 3), "max": round(max(c), 3), "ipc": round(1 / med, 2), "reps": len(c)}
        print(f"{k:14} {med:6.3f} ({min(c):.3f} to {max(c):.3f})  {1 / med:5.2f}")

    lat = [r["ns_per_load"] for r in rows if r["mode"] == "latency"]
    out["chase_latency_ns"] = {"median": round(st.median(lat), 1), "min": round(min(lat), 1), "max": round(max(lat), 1), "reps": len(lat)}
    print(f"pointer-chase latency: {st.median(lat):.1f} ns ({min(lat):.1f} to {max(lat):.1f})")

    w = collections.defaultdict(lambda: collections.defaultdict(list))
    for r in rows:
        if r["mode"] == "window":
            w[r["filler"]][r["n"]].append(r["ns_per_iter"])
    out["window"] = {}
    for f, by_n in w.items():
        ns = sorted(by_n)
        med = [st.median(by_n[n]) for n in ns]
        lo = st.median(med[: max(3, len(ns) // 4)])
        hi = st.median(med[-max(3, len(ns) // 8) :])
        mid = (lo + hi) / 2
        step = None
        # A ratio under 1.5 means the two misses never serialized: no step.
        for i in range(len(ns) - 2) if hi / lo >= 1.5 else []:
            if all(m > mid for m in med[i : i + 3]):
                step = ns[i]
                break
        prev = ns[ns.index(step) - 1] if step is not None and ns.index(step) > 0 else None
        out["window"][f] = {
            "low_ns": round(lo, 1),
            "high_ns": round(hi, 1),
            "ratio": round(hi / lo, 2),
            "last_n_below": prev,
            "first_n_above": step,
            "reps": len(by_n[ns[0]]),
            "points": [[n, round(m, 1), round(min(by_n[n]), 1), round(max(by_n[n]), 1)] for n, m in zip(ns, med)],
        }
        print(f"{f:6} low {lo:6.1f} ns  high {hi:6.1f} ns  ratio {hi / lo:4.2f}  step between n={prev} and n={step}")
    return out


if __name__ == "__main__":
    main()
