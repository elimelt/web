"""data/wait-*.jsonl -> waits.json: per queue, quantiles of the waits in microseconds and what the link carried."""
import glob, json, statistics as st
runs = [json.loads(l) for f in sorted(glob.glob("data/wait-*.jsonl")) for l in open(f)]
for r in runs: r["ns"] = r["ns"][50:]  # starting the probe program disturbs the first ones
out = {}
for cfg in ["alone", "fifo", "priority", "shaped", "whole", "one", "many", "many-shaped"]:
    mine = [r for r in runs if r["cfg"] == cfg]
    ns = sorted(x for r in mine for x in r["ns"])
    assert ns[0] > 0, "a probe was lost"
    q = lambda p: round(ns[min(len(ns) - 1, int(p * len(ns)))] / 1e3, 1)
    row = {"probes": len(ns), "rounds": len(mine), "p10": q(.1), "p50": q(.5), "p90": q(.9), "p99": q(.99), "max": round(ns[-1] / 1e3, 1),
           "medians": [round(st.median(r["ns"]) / 1e3, 1) for r in mine]}
    if cfg != "alone":
        span = [(r["after"][0] - r["before"][0]) for r in mine]
        row["goodput"] = [round((r["after"][2] - r["before"][2]) * 8e3 / s) for r, s in zip(mine, span)]
        row["idle"] = [round(100 * (r["after"][3] - r["before"][3]) / s, 2) for r, s in zip(mine, span)]
        row["backlog"] = [r["backlog"].split(" ", 1)[1] for r in mine]
    row["dots"] = [q((i + .5) / 120) for i in range(120)]
    out[cfg] = row
json.dump(out, open("waits.json", "w"), separators=(",", ":"))
for c, r in out.items(): print(c, {k: v for k, v in r.items() if k != "dots"})
