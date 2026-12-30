"""Summarizes analyze.py's per-run output into summary.json.

A response counts as held when some of its data waited more than HOLD_MS in
the client's receive queue after arriving; the clean runs give the noise
floor that threshold sits above (their largest wait is reported too).

Usage: python3 summarize.py raw/rtt20.analysis.json.gz raw/rtt50.analysis.json.gz ... > summary.json

The committed raw/ holds analyze.py's output (gzipped) and run.py's progress
logs; the client logs and packet captures (50 to 100 MB per path) are not
committed.
"""

import gzip
import json
import statistics
import sys

HOLD_MS = 10.0


def spread(xs):
    return {"median": round(statistics.median(xs), 1), "min": round(min(xs), 1), "max": round(max(xs), 1)}


def ends(runs):
    """Median completion time of each response."""
    return [round(statistics.median(xs), 1) for xs in zip(*([s["end"] for s in r["streams"]] for r in runs))]


def main():
    out = {"hold_threshold_ms": HOLD_MS, "paths": []}
    for path in sys.argv[1:]:
        d = json.load(gzip.open(path, "rt") if path.endswith(".gz") else open(path))
        env = d["environment"]
        rtt = env["args"]["rtt"]
        entry = {"rtt_ms": rtt, "rate_mbit": env["args"]["rate"], "reps": env["args"]["reps"],
                 "drop_nth": {"h2": env["args"]["drop_nth"], "h1": env["args"].get("drop_nth_h1")}, "modes": {}}
        for mode in env["args"].get("modes", ["h2", "h2i", "h1"]):
            runs = [r for r in d["runs"] if r["mode"] == mode]
            clean = {r["rep"]: r for r in runs if not r["lossy"]}
            lossy = {r["rep"]: r for r in runs if r["lossy"]}
            assert all(len(r["drop_ms"]) == 1 for r in lossy.values()), "a lossy run without exactly one drop"
            assert all(r["qdrops"] == 0 for r in runs), "a queue drop"
            noise = max(s["hold_measured"] for r in clean.values() for s in r["streams"])
            held, held_ps, hold, hold_ps, delay, check, excess = [], [], [], [], [], [], []
            for rep, r in lossy.items():
                ss = r["streams"]
                held.append(sum(s["hold_measured"] > HOLD_MS for s in ss))
                held_ps.append(sum(s["hold_per_stream"] > HOLD_MS for s in ss))
                hold.append(max(s["hold_measured"] for s in ss))
                hold_ps.append(max(s["hold_per_stream"] for s in ss))
                check.append(max(abs(s["hold_measured"] - s["hold_in_order"]) for s in ss))
                excess.append(max(s["end"] - s["end_per_stream"] for s in ss))
                if rep in clean:
                    delay.append(max(s["end"] for s in ss) - max(s["end"] for s in clean[rep]["streams"]))
            entry["modes"][mode] = {
                "runs": len(lossy),
                "clean_max_wait_ms": round(noise, 2),
                "held_streams": spread(held),
                "held_streams_per_stream_order": spread(held_ps),
                "longest_hold_ms": spread(hold),
                "longest_hold_per_stream_order_ms": spread(hold_ps),
                "completion_delay_ms": spread(delay),
                # when each response was complete, without and with the loss, in the order requested
                "clean_end_ms": ends(clean.values()),
                "end_ms": ends(lossy.values()),
                # how much sooner any response would be complete if the same arrivals were ordered per stream
                "end_minus_per_stream_end_max_ms": round(max(excess), 2),
                "measured_minus_in_order_rule_max_ms": round(max(check), 2),
                "drop_at_ms": spread([r["drop_ms"][0] for r in lossy.values()]),
            }
        out["environment"] = {k: v for k, v in env.items() if k != "args"}
        out["paths"].append(entry)
    json.dump(out, sys.stdout, indent=1)
    print()


if __name__ == "__main__":
    main()
