#!/usr/bin/env python3
"""Reduces the raw per-trial JSON lines from run.sh to results.json.

    python3 summarize.py raw/ > results.json
"""
import json
import math
import sys
from pathlib import Path


def q(xs, p):
    """Nearest-rank quantile."""
    s = sorted(xs)
    k = max(0, min(len(s) - 1, math.ceil(p * len(s)) - 1))
    return s[k]


def main(raw):
    out = {"election": [], "partition": []}
    for path in sorted(Path(raw).glob("*.jsonl")):
        for line in path.read_text().splitlines():
            d = json.loads(line)
            t = d.pop("trials")
            if d["exp"] == "election":
                down = [x["downtime_ms"] for x in t]
                terms = [x["terms"] for x in t]
                lo = d["election_ticks"] * d["tick_ms"]
                w = d["jitter_ticks"] * d["tick_ms"]
                out["election"].append({
                    "mode": d["mode"],
                    "figure2_timer": d.get("keep_timer", False),
                    "equal_logs": d.get("equal_logs", False),
                    # The upper end is never drawn, except when w is 0:
                    # widths 0 and 1 are the same setting, no randomness.
                    "range_ms": [lo, lo + w],
                    "trials": len(t),
                    "censored": sum(1 for x in t if x.get("censored")),
                    "downtime_ms": {"min": round(min(down), 1), "median": round(q(down, 0.5), 1),
                                    "p90": round(q(down, 0.9), 1), "max": round(max(down), 1)},
                    "terms": {"median": q(terms, 0.5), "p90": q(terms, 0.9), "max": max(terms),
                              "one_term_share": round(sum(1 for x in terms if x == 1) / len(terms), 2)},
                    "downtimes_ms": [round(x, 1) for x in down],
                })
            else:
                n = len(t)
                changed = [x for x in t if x["leader_changed"]]
                gaps = [x["leaderless_ms"] for x in changed if x["leaderless_ms"] > 0]
                out["partition"].append({
                    "mode": d["mode"],
                    "trials": n,
                    "isolate_s": d["isolate_s"],
                    "leader_changed": len(changed),
                    "isolated_term_gain": {"median": q([x["isolated_term"] for x in t], 0.5),
                                           "max": max(x["isolated_term"] for x in t)},
                    "cluster_terms_added": {"median": q([x["terms_added"] for x in t], 0.5),
                                            "max": max(x["terms_added"] for x in t)},
                    "leaderless_ms": ({"median": round(q(gaps, 0.5), 1), "max": round(max(gaps), 1)} if gaps else None),
                })
    json.dump(out, sys.stdout, indent=1)
    print()


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "raw")
