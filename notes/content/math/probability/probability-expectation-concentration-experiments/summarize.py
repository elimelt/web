"""Summarize max-load-raw.json into the table quoted in the note.

Run:  python summarize.py max-load-raw.json > max-load-summary.json
"""
import json, sys
import numpy as np
d = json.load(open(sys.argv[1]))
rows = []
for k in map(str, d["ks"]):
    P = d["predictions"][k]; mu = P["mean"]
    runs = np.array([v for fam in d["seeded"].values() for v in fam[k]])
    r = d["random"][k]
    row = dict(k=int(k), mean=round(mu, 1), runs=len(runs),
               measured_median=round(float(np.median(runs)) / mu, 3),
               measured_min=round(float(runs.min()) / mu, 3), measured_max=round(float(runs.max()) / mu, 3),
               over_chernoff_level=int((runs >= P["chernoff_union"]).sum()),
               over_exact_level=int((runs >= P["exact_union"]).sum()),
               random_median=round(r["median"] / mu, 3),
               unseeded={n: round(v[k] / mu, 3) for n, v in d["unseeded"].items()},
               **{n: round(P[n] / mu, 3) for n in ["exact_union", "chernoff_union", "hoeffding_union", "chebyshev_union", "markov_union", "raab_steger"]})
    rows.append(row)
json.dump({"m": d["m"], "delta": d["delta"], "rows": rows}, sys.stdout, indent=1)
