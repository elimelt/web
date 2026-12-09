#!/usr/bin/env python3
"""Summarizes results/*.json from leasebench.py: mean, min and max over seeds per protocol.
Usage: summarize.py results_dir > summary.json"""
import json
import pathlib
import sys

KEYS = ["read_rate", "write_rate", "reads", "writes", "db_reads", "db_reads_per_write", "stale_reads",
        "stale_per_million", "stale_episodes", "stale_age_p50_ms", "stale_age_max_ms",
        "persistent_stale_keys", "sets_rejected", "waits", "lat_p50_us", "lat_p99_us", "lat_p999_us",
        "hot10_db_reads_per_write", "key0_db_reads_per_write"]


def stats(vals):
    vals = [v for v in vals if v is not None]
    if not vals:
        return None
    return {"mean": sum(vals) / len(vals), "min": min(vals), "max": max(vals), "n": len(vals)}


out = {}
for f in sorted(pathlib.Path(sys.argv[1]).glob("*.json")):
    d = json.loads(f.read_text())
    by = {}
    for r in d["runs"]:
        r["db_reads_per_write"] = r["db_reads"] / max(1, r["writes"])
        r["stale_per_million"] = 1e6 * r["stale_reads"] / max(1, r["reads"])
        by.setdefault(r["mode"], []).append(r)
    out[f.stem] = {"config": {k: d["config"][k] for k in ("seconds", "seeds", "readers", "writers", "write_rate", "keys", "zipf")},
                   "env": d["env"],
                   "modes": {m: {k: stats([r.get(k) for r in rs]) for k in KEYS} for m, rs in by.items()}}
json.dump(out, sys.stdout, indent=1)
