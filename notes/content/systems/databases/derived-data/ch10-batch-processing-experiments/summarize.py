"""Reduces results.json to summary.txt and the figure's data file.

Usage: python -I summarize.py results.json DATA_DIR summary.txt figure.json
"""
import collections, json, statistics as st, sys, zipfile, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mr import hash_partition, FLIGHT_COL

res_path, data, out_txt, out_fig = sys.argv[1:5]
d = json.load(open(res_path))
lines = []
P = lambda *a: lines.append(" ".join(str(x) for x in a))


def mmm(xs, scale=1.0, fmt="{:.3f}"):
    xs = [x * scale for x in xs]
    return f"median {fmt.format(st.median(xs))} (min {fmt.format(min(xs))}, max {fmt.format(max(xs))})"


P("meta", json.dumps(d["meta"]))
for name, runs in d["runs"].items():
    P(f"\n== {name} ({len(runs)} runs)")
    P("  wall s:", mmm([r["wall"] for r in runs]))
    P("  map phase s:", mmm([r["map_phase"] for r in runs]))
    P("  output rows:", runs[0]["out"])
    if "reduce" in runs[0]:
        P("  reduce phase s:", mmm([r["reduce_phase"] for r in runs]))
        P("  shuffle records:", runs[0]["shuffle_records"], "bytes:", runs[0]["shuffle_bytes"])
        if runs[0]["plan"]:
            P("  skew plan (first reducer, count):", runs[0]["plan"])
        R = len(runs[0]["reduce"])
        recs = [x["records"] for x in sorted(runs[0]["reduce"], key=lambda x: x["task"])]
        tot = sum(recs)
        P("  reducer records:", recs, "max/mean %.2f" % (max(recs) / (tot / R)))
        for p in range(R):
            durs = [next(x for x in r["reduce"] if x["task"] == p)["dur"] for r in runs]
            P(f"   r{p}: records {recs[p]} ({100*recs[p]/tot:.1f}%), task ms", mmm(durs, 1000, "{:.0f}"))
        ratio = [max(x["dur"] for x in r["reduce"]) / st.median([x["dur"] for x in r["reduce"]]) for r in runs]
        P("  longest/median reduce task:", mmm(ratio, 1, "{:.2f}"))
        P("  longest reduce task ms:", mmm([max(x["dur"] for x in r["reduce"]) for r in runs], 1000, "{:.0f}"))
        P("  sum of reduce task s:", mmm([sum(x["dur"] for x in r["reduce"]) for r in runs]))
    P("  map tasks: median task ms", mmm([st.median(x["dur"] for x in r["map"]) for r in runs], 1000, "{:.0f}"))
open(out_txt, "w").write("\n".join(lines) + "\n")
print("\n".join(lines))

# Figure data: the first eight flights of the dataset, the dimension rows for
# their keys, and the measured R = 4 reduce tasks of both joins.
with zipfile.ZipFile(os.path.join(data, "flights.csv.zip")) as z:
    flights = z.read("flights.csv").decode().splitlines()[1:]
planes = {l.split(",")[0]: l.split(",") for l in open(os.path.join(data, "planes.csv")).read().splitlines()[1:]}
airlines = {l.split(",")[0]: l.split(",") for l in open(os.path.join(data, "airlines.csv")).read().splitlines()[1:]}
sample = []
for l in flights[:8]:
    f = l.split(",")
    sample.append({"carrier": f[9], "flight": f[10], "tailnum": f[11], "origin": f[12], "dest": f[13], "dep": f[3]})
dims = {
    "tailnum": [{"key": t, "label": f"{planes[t][3].split()[0].title()} {planes[t][4]}"} for t in sorted({s["tailnum"] for s in sample}) if t in planes],
    "carrier": [{"key": c, "label": airlines[c][1]} for c in sorted({s["carrier"] for s in sample})],
}
measured = {}
for key in ("tailnum", "carrier"):
    runs = d["runs"][f"join-{key}-r4"]
    red = []
    for p in range(4):
        xs = [next(x for x in r["reduce"] if x["task"] == p) for r in runs]
        durs = sorted(x["dur"] * 1000 for x in xs)
        red.append({"records": xs[0]["records"], "out": xs[0]["out"], "ms": round(st.median(durs), 1),
                    "ms_min": round(durs[0], 1), "ms_max": round(durs[-1], 1)})
    measured[key] = {"reducers": red, "runs": len(runs)}
carrier_hist = dict(collections.Counter(l.split(",")[FLIGHT_COL["carrier"]] for l in flights).most_common())
fig = {"source": "nycflights13 0.0.3 (PyPI), flights.csv rows 1-8; planes.csv; airlines.csv",
       "flights_total": len(flights), "planes_total": len(planes), "airlines_total": len(airlines),
       "sample": sample, "dims": dims, "measured": measured, "carrier_hist": carrier_hist}
json.dump(fig, open(out_fig, "w"), indent=1)
