"""Summarize netlib_highs.py output: per-problem medians over runs, and the
aggregate numbers the note quotes.

usage: python -I summarize.py results.jsonl [more.jsonl ...] > summary.json
"""
import json, sys, statistics as st
from collections import defaultdict
import numpy as np

rows = [json.loads(l) for f in sys.argv[1:] for l in open(f)]
by = defaultdict(lambda: defaultdict(list))
meta = {}
for r in rows:
    by[r["prob"]][r["method"]].append(r)
    meta[r["prob"]] = dict(m=r["m"], n=r["n"], nnz=r["nnz"], pre_m=r["pre_m"], pre_n=r["pre_n"], opt=r["opt"])

probs = {}
for p, d in by.items():
    e = dict(meta[p])
    for meth, rs in d.items():
        its = {(x["simplex_it"], x["ipm_it"], x["crossover_it"]) for x in rs}
        t = [x["highs_time"] for x in rs]
        e[meth] = dict(status=rs[0]["status"], obj=rs[0]["obj"], relerr=rs[0]["relerr"],
                       simplex_it=rs[0]["simplex_it"], ipm_it=rs[0]["ipm_it"], crossover_it=rs[0]["crossover_it"],
                       iters_identical=len(its) == 1, runs=len(rs), t_med=st.median(t), t_min=min(t), t_max=max(t))
    probs[p] = e

def opt(e, k):
    return k in e and e[k]["status"] == "Optimal"

full = [e for e in probs.values() if all(opt(e, k) for k in ("dual", "primal", "ipm"))]
agg = {}
agg["problems"] = len(probs)
agg["all_three_optimal"] = len(full)
# agreement among methods, and with the netlib optimum
def rel(a, b):
    return abs(a - b) / max(1.0, abs(b))
agg["max_rel_disagreement_between_methods"] = max(max(rel(e["primal"]["obj"], e["dual"]["obj"]), rel(e["ipm"]["obj"], e["dual"]["obj"])) for e in full)
agg["match_netlib_1e-6"] = sum(e["dual"]["relerr"] <= 1e-6 for e in full)
agg["mismatch_netlib"] = sorted((p, probs[p]["dual"]["relerr"]) for p in probs if opt(probs[p], "dual") and probs[p]["dual"]["relerr"] > 1e-6)
agg["iterations_deterministic"] = all(v["iters_identical"] for e in probs.values() for k, v in e.items() if isinstance(v, dict))
# Rows of the model the solver actually iterated on: after presolve.
m = np.array([e["pre_m"] if e["pre_m"] > 0 else e["m"] for e in full], float)
for k, key in (("dual", "simplex_it"), ("primal", "simplex_it"), ("ipm", "ipm_it")):
    it = np.array([e[k][key] for e in full], float)
    ratio = it / m
    slope = np.polyfit(np.log(m), np.log(it), 1)[0]
    agg[k] = dict(iters_median=float(np.median(it)), iters_min=int(it.min()), iters_max=int(it.max()),
                  per_row_median=float(np.median(ratio)), per_row_q1=float(np.quantile(ratio, .25)), per_row_q3=float(np.quantile(ratio, .75)),
                  per_row_max=float(ratio.max()), loglog_slope_vs_m=float(slope),
                  spearman_vs_m=float(np.corrcoef(np.argsort(np.argsort(m)), np.argsort(np.argsort(it)))[0, 1]))
agg["crossover_median"] = float(np.median([e["ipm"]["crossover_it"] for e in full]))
agg["crossover_max"] = int(max(e["ipm"]["crossover_it"] for e in full))
# fastest method by median time
win = defaultdict(int)
for e in full:
    win[min(("dual", "primal", "ipm"), key=lambda k: e[k]["t_med"])] += 1
agg["fastest_count"] = dict(win)
# timing spread over runs
spread = [(e[k]["t_max"] - e[k]["t_min"]) / e[k]["t_med"] for e in full for k in ("dual", "primal", "ipm") if e[k]["t_med"] > 0.01 and e[k]["runs"] > 1]
agg["time_spread_median"] = float(np.median(spread)) if spread else None
agg["time_spread_max"] = float(max(spread)) if spread else None
# bins by rows
bins = [(0, 200), (200, 1000), (1000, 3000), (3000, 10 ** 6)]
agg["bins"] = []
for lo, hi in bins:
    es = [e for e in full if lo <= e["pre_m"] < hi]
    if not es:
        continue
    agg["bins"].append(dict(lo=lo, hi=hi, count=len(es),
                            dual_per_row=float(np.median([e["dual"]["simplex_it"] / max(1, e["pre_m"]) for e in es])),
                            primal_per_row=float(np.median([e["primal"]["simplex_it"] / max(1, e["pre_m"]) for e in es])),
                            ipm_median=float(np.median([e["ipm"]["ipm_it"] for e in es])),
                            ipm_range=[int(min(e["ipm"]["ipm_it"] for e in es)), int(max(e["ipm"]["ipm_it"] for e in es))],
                            t_dual=float(np.median([e["dual"]["t_med"] for e in es])),
                            t_ipm=float(np.median([e["ipm"]["t_med"] for e in es])),
                            ipm_faster_than_dual=sum(e["ipm"]["t_med"] < e["dual"]["t_med"] for e in es)))
json.dump(dict(aggregate=agg, problems=probs), sys.stdout, indent=None, sort_keys=True)
