"""Pool run_dv.py output into dv_summary.json (the numbers the note cites).

    python3 summarize_dv.py <dv_raw.json> dv_summary.json
"""
import json, statistics as st, sys

raw = json.load(open(sys.argv[1]))
topos = [k for k in raw if not k.startswith("_")]
out = {"seeds": raw["_seeds"], "topologies": {t: {"n": raw[t]["n"], "m": raw[t]["m"],
       "failures": len(raw[t]["failures"]), "bridges": sum(f["bridge"] for f in raw[t]["failures"].values())} for t in topos},
       "pooled": {}}


def q(xs, p):
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(p * len(xs)))]


for mode in ("triggered", "periodic"):
    for rule in ("none", "split", "poison"):
        for bridge in (True, False):
            runs = [r for t in topos for f in raw[t]["failures"].values() if f["bridge"] == bridge
                    for r in f["runs"][f"{mode}/{rule}"]]
            conv = [r["last_change"] for r in runs]
            out["pooled"][f"{mode}/{rule}/{'bridge' if bridge else 'non-bridge'}"] = {
                "runs": len(runs),
                "all_correct": all(r["correct"] for r in runs),
                "conv_s": {"median": round(st.median(conv), 1), "p10": round(q(conv, 0.1), 1),
                           "p90": round(q(conv, 0.9), 1), "max": round(max(conv), 1)},
                "runs_with_counting": sum(r["bogus_adoptions"] > 0 for r in runs),
                "bogus_adoptions_median": st.median(r["bogus_adoptions"] for r in runs),
                "triggered_packets_median": st.median(r["trig_packets"] for r in runs),
            }
ls = [f for t in topos for f in raw[t]["failures"].values()]
out["link_state"] = {"flood_tx_median": st.median(f["ls_tx"] for f in ls),
                     "flood_tx_max": max(f["ls_tx"] for f in ls),
                     "flood_depth_median": st.median(f["ls_depth"] for f in ls),
                     "flood_depth_max": max(f["ls_depth"] for f in ls)}
out["dv_triggered_packets_median_all"] = st.median(r["trig_packets"] for t in topos for f in raw[t]["failures"].values()
                                                   for r in f["runs"]["triggered/poison"])
json.dump(out, open(sys.argv[2], "w"), indent=1)
for k, v in out["pooled"].items():
    print(k, v)
print(out["link_state"], out["dv_triggered_packets_median_all"])
