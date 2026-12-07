#!/usr/bin/env python3
"""Summarize GcBench runs: throughput, safepoint pauses, GC-thread CPU, latency.

Usage: python3 analyze.py <raw-dir> > results.json

For each run (<collector>-<heap>-r<rep>.json plus its -Xlog file):
  closed loop  : requests/s, safepoint pauses inside the window, GC-thread CPU
  open loop    : request latency percentiles at the fixed rate, pauses inside the window
Pauses are the "Total" of each GC safepoint in the safepoint log (time to reach
the safepoint plus time at it), also split into the two parts. GC-thread CPU is the utime+stime growth of the
JVM's GC threads (VM Thread, GC Thread#n, G1*, Z*, Shenandoah*) read from /proc.
Mutator-side delays are counted separately: ZGC allocation/relocation stalls and
Shenandoah's allocation pacing (summed over threads, per-cycle gc+stats lines).
"""
import glob
import json
import os
import re
import statistics
import sys

SAFEPOINT = re.compile(r'^\[([\d.]+)s\]\[safepoint\s*\] Safepoint "([^"]+)".*Reaching safepoint: (\d+) ns.*At safepoint: (\d+) ns.*Total: (\d+) ns')
GCLINE = re.compile(r"^\[([\d.]+)s\]\[gc\s*\] (.*)$")
PACING = re.compile(r"^\[([\d.]+)s\]\[gc,stats\s*\] Pacing\s+(\d+) us$")  # Shenandoah, per cycle
GC_OP = re.compile(r"G1|Gen|Parallel|Shenandoah|^Z|GC")
GC_THREAD = re.compile(r"^(VM Thread|GC Thread|G1 |Z|Shenandoah|Shenandoa)")
TICK = 100.0  # USER_HZ


def pct(xs, q):
    if not xs:
        return 0.0
    xs = sorted(xs)
    k = max(0, min(len(xs) - 1, int(round(q * (len(xs) - 1)))))
    return xs[k]


def gc_cpu(start, end):
    a = {t["tid"]: t for t in start}
    total = 0
    for t in end:
        if GC_THREAD.match(t["name"]):
            total += t["ticks"] - a.get(t["tid"], {"ticks": 0})["ticks"]
    return total / TICK


STALL = re.compile(r"(Allocation|Relocation) Stall \(.*\) ([\d.]+)ms")


def stalls(lines):
    """ZGC's per-thread allocation and relocation stalls, in ms."""
    return [float(m.group(2)) for l in lines for m in [STALL.search(l)] if m]


def window(events, t0, t1):
    return [e for e in events if t0 <= e[0] * 1000 <= t1]


def one(path_json):
    tag = os.path.basename(path_json)[:-5]
    gc, heap, rep = tag.split("-")
    with open(path_json) as f:
        text = f.read().strip()
    if not text:
        return {"collector": gc, "heap_mb": int(heap), "rep": int(rep[1:]), "failed": True}
    d = json.loads(text.splitlines()[-1])
    sp, lines, pacing = [], [], []
    with open(path_json[:-5] + ".log") as f:
        for line in f:
            m = SAFEPOINT.match(line)
            if m:
                if GC_OP.search(m.group(2)):
                    # (time, op, total ms, time-to-safepoint ms, at-safepoint ms)
                    sp.append((float(m.group(1)), m.group(2), int(m.group(5)) / 1e6, int(m.group(3)) / 1e6, int(m.group(4)) / 1e6))
                continue
            m = GCLINE.match(line)
            if m:
                lines.append((float(m.group(1)), m.group(2)))
                continue
            m = PACING.match(line.rstrip())
            if m:
                pacing.append((float(m.group(1)), int(m.group(2)) / 1000))

    def phase(p):
        t0, t1 = p["t0_ms"], p["t1_ms"]
        ps = [e[2] for e in window(sp, t0, t1)]
        ttsp = [e[3] for e in window(sp, t0, t1)]
        at = [e[4] for e in window(sp, t0, t1)]
        ls = [e[1] for e in window(lines, t0, t1)]
        secs = (t1 - t0) / 1000
        return {
            "pauses": len(ps),
            "pause_p50_ms": round(pct(ps, 0.5), 3),
            "pause_p99_ms": round(pct(ps, 0.99), 3),
            "pause_max_ms": round(max(ps, default=0), 3),
            "pause_total_ms": round(sum(ps), 1),
            "at_p99_ms": round(pct(at, 0.99), 3),
            "at_max_ms": round(max(at, default=0), 3),
            "ttsp_p99_ms": round(pct(ttsp, 0.99), 3),
            "ttsp_max_ms": round(max(ttsp, default=0), 3),
            "full_gcs": sum("Pause Full" in l for l in ls),
            "degenerated": sum("Degenerated" in l for l in ls),
            "pacing_ms": round(sum(e[1] for e in window(pacing, t0, t1)), 1),
            "stalls": len(stalls(ls)),
            "stall_total_ms": round(sum(stalls(ls)), 1),
            "stall_max_ms": round(max(stalls(ls), default=0), 3),
            "gc_cpu_s": round(gc_cpu(p["cpu_start"], p["cpu_end"]), 2),
            "gc_cpu_share": round(gc_cpu(p["cpu_start"], p["cpu_end"]) / (2 * secs), 3),
            "ops": sorted({e[1] for e in window(sp, t0, t1)}),
        }

    c = d["closed"]
    out = {
        "collector": gc,
        "heap_mb": int(heap),
        "rep": int(rep[1:]),
        "live_after_full_gc_mb": d["used_after_gc_mb"],
        "closed": {"rps": round(c["rps"]), **phase(c)},
    }
    o = d.get("open")
    if o:
        out["open"] = {
            "rate": o["rate"],
            "lat_p50_us": o["p50_us"],
            "lat_p99_us": o["p99_us"],
            "lat_p999_us": o["p999_us"],
            "lat_max_us": o["max_us"],
            **phase(o),
        }
    return out


def agg(runs, phase, key):
    xs = [r[phase][key] for r in runs if phase in r]
    return {"mean": round(statistics.mean(xs), 3), "min": min(xs), "max": max(xs)} if xs else None


def main():
    raw = sys.argv[1]
    runs = [one(p) for p in sorted(glob.glob(os.path.join(raw, "*.json")))]
    groups = {}
    for r in runs:
        groups.setdefault((r["collector"], r["heap_mb"]), []).append(r)
    summary = []
    order = ["serial", "parallel", "g1", "zgen", "shen"]
    for (gc, heap), rs in sorted(groups.items(), key=lambda kv: (order.index(kv[0][0]), kv[0][1])):
        ok = [r for r in rs if not r.get("failed")]
        row = {"collector": gc, "heap_mb": heap, "runs": len(ok), "failed": len(rs) - len(ok)}
        for k in ["rps", "pauses", "pause_p50_ms", "pause_p99_ms", "pause_max_ms", "pause_total_ms", "at_p99_ms", "at_max_ms", "ttsp_p99_ms", "ttsp_max_ms", "gc_cpu_share", "full_gcs", "degenerated", "pacing_ms", "stalls", "stall_total_ms", "stall_max_ms"]:
            row[f"closed_{k}"] = agg(ok, "closed", k)
        for k in ["lat_p50_us", "lat_p99_us", "lat_p999_us", "lat_max_us", "pauses", "pause_p99_ms", "pause_max_ms", "gc_cpu_share", "pacing_ms", "stalls", "stall_total_ms", "stall_max_ms"]:
            row[f"open_{k}"] = agg(ok, "open", k)
        summary.append(row)
    json.dump({"summary": summary, "runs": runs}, sys.stdout, indent=1)


if __name__ == "__main__":
    main()
