"""Where 20 thread-seconds went, per collector and heap: mean of three 10 s closed-loop runs.

stopped: 2 threads x total safepoint time. waiting: ZGC allocation stalls plus Shenandoah pacing,
each summed over threads. A wait can overlap a stop, so the two together are an upper bound.
Also, for Serial: collections predicted from requests/s x bytes per request x 10 s / eden, and
the median stop. Eden is from -Xlog:gc+heap+exit; the bytes per request from AllocPerRequest.java.
Usage: python3 ledger.py results.json > ledger.json
"""
import collections
import json
import statistics
import sys

BYTES_PER_REQUEST = 3550
EDEN_KIB = {300: 81920, 600: 163840, 1200: 327680}


def ledger(runs):
    groups = collections.defaultdict(list)
    for r in runs:
        groups[r["collector"], r["heap_mb"]].append(r["closed"])
    rows = []
    for (collector, heap), rs in groups.items():
        mean = lambda key: statistics.mean(r[key] for r in rs)
        row = {
            "collector": collector, "heap_mb": heap, "krps": round(mean("rps") / 1000),
            "stopped_s": round(2 * mean("pause_total_ms") / 1000, 2),
            "waiting_s": round((mean("pacing_ms") + mean("stall_total_ms")) / 1000, 2),
            "gc_cpu_s": round(mean("gc_cpu_s"), 2),
        }
        if collector == "serial":
            row["predicted"] = round(mean("rps") * BYTES_PER_REQUEST * 10 / (EDEN_KIB[heap] * 1024), 1)
            row["logged"] = round(mean("pauses"), 1)
            row["median_stop_ms"] = round(mean("pause_p50_ms"), 1)
        rows.append(row)
    return rows


if __name__ == "__main__":
    print(json.dumps(ledger(json.load(open(sys.argv[1]))["runs"]), indent=1))
