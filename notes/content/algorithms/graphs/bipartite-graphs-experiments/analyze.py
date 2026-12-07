"""Summarize results.jsonl: one row per graph and orientation.

  python3 analyze.py results.jsonl > summary.json
Times: the median over all seeds x repetitions, and the min and max of the
per-seed medians.
"""
import json
import statistics as st
import sys
from collections import defaultdict

rows = defaultdict(list)
for line in open(sys.argv[1]):
    r = json.loads(line)
    rows[(r["graph"], r["swap"])].append(r)
out = []
for (g, sw), rs in rows.items():
    assert all(r["ok"] and r["bipartite"] for r in rs)
    assert len({r["matching"] for r in rs}) == 1
    def t(key):
        per_seed = [st.median(r[key]) for r in rs]
        return {"median": round(st.median(x for r in rs for x in r[key]), 3), "seed_min": round(min(per_seed), 3), "seed_max": round(max(per_seed), 3)}
    r0 = rs[0]
    out.append({
        "graph": g, "left_is_file_right_side": sw, "nL": r0["nL"], "nR": r0["nR"], "m": r0["m"],
        "matching": r0["matching"], "bound_2sqrt_s_plus_2": r0["bound"], "sqrt_V": r0["sqrtV"],
        "phases": sorted(r["phases"] for r in rs),
        "first_phase_share": [round(r["paths_per_phase"][0] / r["matching"], 4) for r in rs],
        "longest_path": max(max(r["path_lengths"]) for r in rs),
        "cover_left_right": sorted({(r["cover_left"], r["cover_right"]) for r in rs}),
        "hk_scans_median": st.median(r["hk_scans"] for r in rs), "kuhn_scans_median": st.median(r["kuhn_scans"] for r in rs),
        "hk_ms": t("hk_ms"), "kuhn_ms": t("kuhn_ms"),
        "colour_ms_median": round(st.median(r["colour_ms"] for r in rs), 3),
    })
json.dump(out, sys.stdout, indent=1)
print()
