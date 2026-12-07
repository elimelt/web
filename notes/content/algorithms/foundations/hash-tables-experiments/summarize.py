"""Summarize the raw CSVs into summary.json (read by the note).

    python3 summarize.py [dir-with-fill.csv-weak.csv-churn.csv-bench.csv]

fill:  per scheme, metric and load factor, the mean over seeds and the
       lowest and highest seed, plus Knuth's and the uniform-hashing values.
weak:  the same for the structured key sets.
churn: per scheme and load factor, the series averaged over seeds, and the
       time average over the steady part (1 to 8 m operations).
bench: per scheme, table size, load factor and mode, the median over the
       five runs and the lowest and highest run (ns per lookup).
"""
import csv
import json
import math
import statistics as st
import sys
from collections import defaultdict
from pathlib import Path

d = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
out = {}


def knuth(a):
    return {"hit": 0.5 * (1 + 1 / (1 - a)), "miss": 0.5 * (1 + 1 / (1 - a) ** 2),
            "uniform_hit": math.log(1 / (1 - a)) / a, "uniform_miss": 1 / (1 - a),
            "chain_hit": 1 + a / 2, "chain_miss": a}


def agg(path):
    g = defaultdict(list)
    for r in csv.DictReader(open(path)):
        g[(r["scheme"], r["metric"], float(r["alpha"]))].append(float(r["value"]))
    res = defaultdict(dict)
    for (s, met, a), v in sorted(g.items()):
        res[s].setdefault(met, []).append(
            {"alpha": round(a, 4), "mean": round(st.mean(v), 4), "lo": round(min(v), 4), "hi": round(max(v), 4), "n": len(v)})
    return res


out["fill"] = agg(d / "fill.csv")
out["formulas"] = [{"alpha": round(0.05 * i, 2), **{k: round(v, 4) for k, v in knuth(0.05 * i).items()}}
                   for i in range(1, 20)]
out["weak"] = agg(d / "weak.csv")

rows = list(csv.DictReader(open(d / "churn.csv")))
series = defaultdict(lambda: defaultdict(list))
for r in rows:
    series[(r["scheme"], r["alpha"])][float(r["ops_per_m"])].append(r)
churn = {}
for (s, a), by in sorted(series.items()):
    pts = []
    steady = []
    for ops, v in sorted(by.items()):
        rec = {"ops": ops, "seeds": len(v),
               "tomb": round(st.mean(float(x["tomb_frac"]) for x in v), 4),
               "miss": round(st.mean(float(x["miss_mean"]) for x in v), 3),
               "miss_lo": round(min(float(x["miss_mean"]) for x in v), 3),
               "miss_hi": round(max(float(x["miss_mean"]) for x in v), 3)}
        f = [float(x["free_mean"]) for x in v if x["free_mean"] != "nan"]
        if f:
            rec["free"] = round(st.mean(f), 3)
        if abs(ops * 4 - round(ops * 4)) < 1e-9 or ops == max(by):  # every m/4 operations, and the last
            pts.append(rec)
        if 1 <= ops <= 8 and len(v) == 3:
            steady.append(rec)
    allpts = [p for _, v in sorted(by.items()) for p in v]
    entry = {"series": pts,
             "miss_range_of_seed_means": [round(min(st.mean(float(x["miss_mean"]) for x in v) for v in by.values()), 3),
                                          round(max(st.mean(float(x["miss_mean"]) for x in v) for v in by.values()), 3)],
             "tomb_max": round(max(float(x["tomb_frac"]) for x in allpts), 4), "rebuilds_at_end": max(int(x["rebuilds"]) for x in rows if x["scheme"] == s and x["alpha"] == a),
             "last_ops": pts[-1]["ops"]}
    if steady:
        entry["steady_miss"] = round(st.mean(p["miss"] for p in steady), 3)
        entry["steady_miss_max"] = max(p["miss"] for p in steady)
        entry["steady_tomb"] = round(st.mean(p["tomb"] for p in steady), 4)
        if "free" in steady[0]:
            entry["steady_free"] = round(st.mean(p["free"] for p in steady), 3)
    churn[f"{s}@{a}"] = entry
out["churn"] = churn

if (d / "bench.csv").exists():
    g = defaultdict(list)
    alph = defaultdict(list)
    for r in csv.DictReader(open(d / "bench.csv")):
        key = (r["scheme"], int(r["lg"]), round(float(r["alpha"]), 2), r["mode"])
        g[key].append(float(r["ns"]))
        alph[key].append(float(r["alpha"]))
    bench = defaultdict(list)
    for (s, lg, a, mode), v in sorted(g.items()):
        bench[f"{s}/{lg}/{mode}"].append({"alpha": round(st.mean(alph[(s, lg, a, mode)]), 4),
                                          "median": round(st.median(v), 2), "lo": round(min(v), 2), "hi": round(max(v), 2),
                                          "runs": len(v)})
    out["bench"] = bench

json.dump(out, open(d / "summary.json", "w"), separators=(",", ":"))
print("wrote", d / "summary.json")
