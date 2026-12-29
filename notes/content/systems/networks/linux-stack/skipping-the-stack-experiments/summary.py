#!/usr/bin/env python3
"""Medians and spreads of the recorded runs: summary.py > summary.json"""
import json, os, statistics as st
here = os.path.dirname(os.path.abspath(__file__)); load = lambda f: [json.loads(l) for l in open(f"{here}/{f}") if l[0] == "{"]
q = lambda v, p: sorted(v)[min(len(v) - 1, int(p * len(v)))]
out = {}
if os.path.exists(f"{here}/wait.jsonl"):
    for w in ("sleep", "busy_poll", "spin"):
        r = [x for x in load("wait.jsonl") if x["wait"] == w]; a = [x for x in r if x["answered"]]
        out.setdefault("wait", {})[w] = {"asked": len(r), "answered": len(a), **{f"p{p}_us": q([x["us"] for x in a], p / 100) for p in (10, 50, 90, 99)},
            "cpu_us": st.median(x["cpu_us"] for x in a), "irqs_per_answer": round(st.mean(x["irqs"] for x in a), 3)}
if os.path.exists(f"{here}/ladder.jsonl"):
    runs = load("ladder.jsonl"); kind = lambda r: r["exit"] + ("_other_cpu" if r.get("reader_cpu") == 3 else ""); exits = list(dict.fromkeys(map(kind, runs)))
    # What one poll of an empty ring costs, taken off every run once per wakeup of the NAPI thread.
    poll = st.median(r["kernel_busy"] * 1e9 / r["wakes"] for r in runs if r["asked"] == 0)
    out["empty_poll_ns"] = round(poll); out["ladder"] = {}
    for x in exits:
        r = [r for r in runs if kind(r) == x and r["asked"]]
        k = [(y["kernel_busy"] * 1e9 - y["wakes"] * poll) / y["pps"] for y in r]; p = [y.get("app_ns", 0) for y in r]; both = [a + b for a, b in zip(k, p)]
        out["ladder"][x] = {"runs": len(r), "pps": round(st.median(y["pps"] for y in r)), "kernel_ns": round(st.median(k), 1), "program_ns": round(st.median(p), 1),
            "total_quartiles": [round(q(both, .25)), round(q(both, .75))], "total_range": [round(min(both)), round(max(both))],
            "per_call": st.median(y.get("per_call", 0) for y in r), "lost": round(1 - min(y.get("delivered", 1) for y in r), 4)}
if os.path.exists(f"{here}/miss.jsonl"):
    m = load("miss.jsonl"); out["miss_ns"] = {str(b): round(st.median(x["ns"] for x in m if x["mb"] == b), 1) for b in sorted({x["mb"] for x in m})}
print(json.dumps(out, indent=1))
