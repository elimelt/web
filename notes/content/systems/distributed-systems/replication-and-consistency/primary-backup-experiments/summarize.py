"""Reduces results/*.jsonl to results.json: per setting, the median and range
over runs of every measured quantity."""
import json, statistics, sys
from collections import defaultdict
from pathlib import Path

d = Path(sys.argv[1] if len(sys.argv) > 1 else "results")


def stats(xs):
    xs = sorted(xs)
    return {"median": round(statistics.median(xs), 3), "min": round(xs[0], 3), "max": round(xs[-1], 3), "n": len(xs)}


def load(name):
    p = d / f"{name}.jsonl"
    return [json.loads(l) for l in p.read_text().splitlines()] if p.exists() else []


out = {}
groups = defaultdict(list)
for r in load("latency"):
    groups[r["mode"]].append(r)
out["latency_ms"] = {m: {k: stats([r[k] for r in rs]) for k in ("p50", "p99", "mean")} for m, rs in groups.items()}

groups = defaultdict(list)
for r in load("crash"):
    groups[r["mode"]].append(r)
out["crash"] = {}
for m, rs in groups.items():
    out["crash"][m] = {k: stats([r[k] for r in rs]) for k in ("acked", "lost", "committed_unacked", "tput", "promote_ms", "first_write_ms")}
    out["crash"][m]["trials_with_loss"] = sum(r["lost"] > 0 for r in rs)
    out["crash"][m]["slow_promotions"] = sum(r["promote_ms"] > 1000 for r in rs)

groups = defaultdict(list)
for r in load("partition"):
    groups[f'{r["mode"]}-timeout{r["timeout_ms"]}'].append(r)
out["partition"] = {m: {k: stats([r[k] for r in rs]) for k in ("acked_after_cut", "acked_missing_on_new", "acked_with_warning", "old_only_rows", "promote_ms")}
                    for m, rs in groups.items()}
json.dump(out, sys.stdout, indent=1)
print()
