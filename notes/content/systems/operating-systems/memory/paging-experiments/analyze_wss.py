"""Summarize the working-set samples from run_wss.sh.

    python3 analyze_wss.py wss > wss_summary.json
"""
import json
import statistics as st
import sys
from pathlib import Path

d = Path(sys.argv[1])
out = {}
for prog in ("cc1", "xz"):
    base = [json.loads((d / f"{prog}-0-f0-{r}.summary.json").read_text())["wall_s"] for r in (1, 2, 3)]
    res = {"baseline_wall_s": base, "intervals": {}}
    for ms, flush in [(m, f) for f in (1, 0) for m in (10, 100, 1000)]:
        runs = []
        for r in (1, 2, 3):
            rows = [json.loads(l) for l in (d / f"{prog}-{ms}-f{flush}-{r}.jsonl").read_text().splitlines()]
            s = json.loads((d / f"{prog}-{ms}-f{flush}-{r}.summary.json").read_text())
            rows = rows[1:]  # the first sample counts everything since exec
            ref = [x["ref_kb"] / 1024 for x in rows]
            rss = [x["rss_kb"] / 1024 for x in rows]
            frac = [x["ref_kb"] / x["rss_kb"] for x in rows if x["rss_kb"]]
            cpu = [b["cpu"] - a["cpu"] for a, b in zip(rows, rows[1:])]
            runs.append({
                "samples": len(rows),
                "wall_s": s["wall_s"],
                "ws_mib_median": round(st.median(ref), 1),
                "ws_mib_min": round(min(ref), 1),
                "ws_mib_max": round(max(ref), 1),
                "rss_mib_peak": round(max(rss), 1),
                "ws_over_rss_median": round(st.median(frac), 3),
                "cpu_per_interval_ms_median": round(1e3 * st.median(cpu), 2) if cpu else None,
                "sample_ms_median": round(st.median(x["sample_ms"] for x in rows), 3),
            })
        res["intervals"][f"{ms}ms" + ("" if flush else " no flush")] = runs
    out[prog] = res
print(json.dumps(out, indent=1))
