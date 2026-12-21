#!/usr/bin/env python3
"""summarize.py DIR: the tables quoted in the note, from DIR/results.jsonl and DIR/dist.jsonl.

Every cell is the median over runs with the min-max range across runs in brackets.
Latencies are each run's median connect() time over 2,000 new connections."""
import json, statistics, sys

d = sys.argv[1] if len(sys.argv) > 1 else "."
rows = [json.loads(l) for l in open(f"{d}/results.jsonl")]


def cell(vals, digits=1):
    m = statistics.median(vals)
    return f"{m:.{digits}f} [{min(vals):.{digits}f}-{max(vals):.{digits}f}]"


print("| N | mode | rules | full sync (ms) | one-Service sync (ms) | first Service (µs) | last Service (µs) | endpoint, no Service (µs) |")
print("| --- | --- | --- | --- | --- | --- | --- | --- |")
for n in sorted({r["N"] for r in rows}):
    for mode in ("iptables", "nftables"):
        rs = [r for r in rows if r["N"] == n and r["mode"] == mode]
        if not rs:
            continue
        rules = sorted({r.get("nat_rules") or r.get("nft_rules") for r in rs})
        extra = ""
        if mode == "nftables":
            extra = f" ({rs[0]['service_ips_elems']} map elements)"
        partial = [p["ms"] for r in rs for p in r["partial_syncs"]]
        full_flags = {p["full"] for r in rs for p in r["partial_syncs"]}
        print(f"| {n:,} | {mode} | {'/'.join(map(str, rules))}{extra} | {cell([r['first_sync_ms'] for r in rs], 0)} | "
              f"{cell(partial, 0)}{'' if full_flags == {False} else ' (some full)'} | {cell([r['lat_first']['p50'] for r in rs])} | "
              f"{cell([r['lat_last']['p50'] for r in rs])} | {cell([r['lat_direct']['p50'] for r in rs])} |")

print()
print("p10-p90 of connect() within runs (µs), last Service:")
for n in sorted({r["N"] for r in rows}):
    for mode in ("iptables", "nftables"):
        rs = [r for r in rows if r["N"] == n and r["mode"] == mode]
        if rs:
            print(f"  N={n} {mode}: " + ", ".join(f"{r['lat_last']['p10']:.1f}-{r['lat_last']['p90']:.1f}" for r in rs)
                  + "   KUBE-SERVICES length " + str(sorted({r['kube_services_len'] for r in rs})))

try:
    dist = [json.loads(l) for l in open(f"{d}/dist.jsonl")]
except FileNotFoundError:
    dist = []
for mode in ("iptables", "nftables"):
    rs = [r for r in dist if r["mode"] == mode]
    if not rs:
        continue
    tot = {}
    for r in rs:
        for k, v in r["counts"].items():
            tot[k] = tot.get(k, 0) + v
    n = sum(tot.values()); e = n / len(tot)
    chi2 = sum((v - e) ** 2 / e for v in tot.values())
    per_run = [sorted(r["counts"].values()) for r in rs]
    print(f"dist {mode}: {n} connections, " + ", ".join(f"{k} {v} ({100 * v / n:.2f}%)" for k, v in sorted(tot.items()))
          + f"; chi2 {chi2:.2f} (df {len(tot) - 1}); per-run min/max {[(min(p), max(p)) for p in per_run]}")
    for r in rs:
        if "hold" in r:
            print("  hold:", r["hold"])
