"""Summarize results/trial-*.jsonl (written by lagexp.py) into one JSON object.

For every measurement it gives the median over trials of each trial's
statistic and the range over trials, so the spread between clusters shows.

    python3 summarize.py results > results.json
"""
import glob, json, statistics, sys

rows = []
for path in sorted(glob.glob(f"{sys.argv[1]}/trial-*.jsonl")):
    for line in open(path):
        rows.append(json.loads(line))
trials = sorted({r["trial"] for r in rows})


def spread(xs, digits=2):
    xs = [x for x in xs if x is not None]
    return {"median": round(statistics.median(xs), digits), "min": round(min(xs), digits), "max": round(max(xs), digits)}


out = {"trials": trials, "cluster": next(r for r in rows if r["kind"] == "cluster")}
out["cluster"].pop("trial")

lag = {}
for load in (False, True):
    for node in ("s1", "s2"):
        rs = [r for r in rows if r["kind"] == "lag" and r["load"] == load and r["node"] == node]
        lag[f"{'load' if load else 'idle'}/{node}"] = {
            "probes_per_trial": spread([r["n"] for r in rs], 0),
            "median_ms": spread([r["median"] for r in rs]),
            "p99_ms": spread([r["p99"] for r in rs]),
            "max_ms": spread([r["max"] for r in rs]),
            "pgbench_tps": spread([r["tps"] for r in rs], 0) if load else None,
        }
out["lag"] = lag

ryw = {}
for load in (False, True):
    for v in ("async_near", "async_far", "remote_apply", "lsn"):
        rs = [r for r in rows if r["kind"] == "ryw" and r["load"] == load and r["variant"] == v]
        ryw[f"{'load' if load else 'idle'}/{v}"] = {
            "reads_per_trial": rs[0]["n"],
            "stale_pct": spread([100.0 * r["stale"] / r["n"] for r in rs], 1),
            "waited_pct": spread([100.0 * r["waited"] / r["n"] for r in rs], 1),
            "write_median_ms": spread([r["write_ms"]["median"] for r in rs]),
            "write_p99_ms": spread([r["write_ms"]["p99"] for r in rs]),
            "read_median_ms": spread([r["read_ms"]["median"] for r in rs]),
            "read_p99_ms": spread([r["read_ms"]["p99"] for r in rs]),
        }
    if load:
        ryw["load/pgbench_tps"] = spread([r["tps"] for r in rows if r["kind"] == "ryw_load" and r["load"]], 0)
out["ryw"] = ryw

mono = {}
for v in ("random", "sticky", "floor"):
    rs = [r for r in rows if r["kind"] == "mono" and r["variant"] == v]
    mono[v] = {
        "reads_per_trial": rs[0]["n"],
        "backward_pct": spread([100.0 * r["backward"] / r["n"] for r in rs], 1),
        "waited_pct": spread([100.0 * r["waited"] / r["n"] for r in rs], 1),
        "read_median_ms": spread([r["read_ms"]["median"] for r in rs]),
        "read_p90_ms": spread([r["read_ms"]["p90"] for r in rs]),
        "read_p99_ms": spread([r["read_ms"]["p99"] for r in rs]),
    }
out["mono"] = mono

conflict = {}
for fb in (False, True):
    rs = [r for r in rows if r["kind"] == "conflict" and r["feedback"] == fb]
    conflict["feedback_on" if fb else "feedback_off"] = {
        "s1_max_lag_ms": spread([r["s1"]["max"] for r in rs], 0),
        "s1_median_lag_ms": spread([r["s1"]["median"] for r in rs], 1),
        "s2_max_lag_ms": spread([r["s2"]["max"] for r in rs], 1),
        "holder": sorted({r["holder"]["result"] for r in rs}),
        "holder_ended_after_s": spread([r["holder"].get("after_s") for r in rs]) if not fb else None,
    }
out["conflict"] = conflict
json.dump(out, sys.stdout, indent=1)
print()
