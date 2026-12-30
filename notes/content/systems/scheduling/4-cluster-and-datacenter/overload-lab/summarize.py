#!/usr/bin/env python3
"""Summarizes results.jsonl and the spike runs: prints a table per policy and,
with --write, the medians that the note's figures and their tests use
(notes/src/figures/<path of the note>/measured.json)."""
import json, os, statistics, sys
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "../../../../../src/figures/systems/scheduling/4-cluster-and-datacenter/admission-control-backpressure-overload/measured.json")

rows = [json.loads(l) for l in open(os.path.join(HERE, "results.jsonl"))]
by = defaultdict(list)
for r in rows:
    by[(r["policy"], r["rate"])].append(r)
rates = sorted({r["rate"] for r in rows})
policies = [p for p in ["none", "fixed", "queue", "codel", "gradient", "gradient-v1"] if any(k[0] == p for k in by)]

print(f"{'policy':12s} {'rate':>5s} {'n':>2s} {'goodput (min-max)':>22s} {'shed':>7s} {'timeout':>7s} {'p99 ms':>7s} {'done/s':>7s} {'useful':>6s}")
for p in policies:
    for rate in rates:
        rs = by.get((p, rate), [])
        if not rs:
            continue
        g = [r["goodput_rps"] for r in rs]
        p99 = [r["p99_ms"] for r in rs if r["p99_ms"] >= 0]
        done = [r["server_completions"] / r["elapsed_s"] for r in rs]
        useful = statistics.median(g) / statistics.median(done) if statistics.median(done) else 0
        print(f"{p:12s} {rate:5d} {len(rs):2d} {statistics.median(g):8.0f} ({min(g):5.0f}-{max(g):5.0f}) "
              f"{statistics.median(r['shed_rps'] for r in rs):7.0f} {statistics.median(r['timeout_rps'] for r in rs):7.0f} "
              f"{(statistics.median(p99) if p99 else -1):7.1f} {statistics.median(done):7.0f} {useful:6.2f}")

def medians(rs, key, digits=0):
    # -1 stands for "no request succeeded".
    return round(statistics.median(r[key] for r in rs), digits)


data = {"steady": {}, "spike": {}}
for p in policies:
    data["steady"][p] = {
        str(rate): {"goodput": medians(rs, "goodput_rps"), "shed": medians(rs, "shed_rps"),
                    "timeout": medians(rs, "timeout_rps"), "p99": medians(rs, "p99_ms", 1)}
        for rate in rates if (rs := by.get((p, rate)))
    }
# The spike runs: base 1400/s, 3500/s from 4 s to 6 s, 16 s, with 2 immediate
# retries (spike.jsonl) and, for the server without admission control, none
# (spike-noretry.jsonl).
spike = {}
for name, retries in (("spike.jsonl", 2), ("spike-noretry.jsonl", 0)):
    path = os.path.join(HERE, name)
    if not os.path.exists(path):
        continue
    for r in map(json.loads, open(path)):
        d = spike.setdefault(str(retries), {}).setdefault(r["policy"], {"goodput": [], "attempts": []})
        d["goodput"].append(r["goodput_per_second"])
        d["attempts"].append(r["attempts_per_second"])
for retries, pols in spike.items():
    for p, d in pols.items():
        g = [statistics.median(x) for x in zip(*d["goodput"])]
        a = [statistics.median(x) for x in zip(*d["attempts"])]
        print(f"spike retries={retries} {p:9s} goodput/s {[int(v) for v in g]}")
        print(f"{'':27s} attempts/s {[int(v) for v in a]}")
        data["spike"][f"{p}-{retries}"] = {"goodput": g, "attempts": a}

if "--write" in sys.argv:
    with open(OUT, "w") as f:
        json.dump(data, f, separators=(",", ":"))
        f.write("\n")
    print("wrote", os.path.normpath(OUT))
