"""Summarize results.json from ltr_bench.py into summary.json and a text table.

Usage: python summarize.py results.json summary.json
"""

import json
import sys

import numpy as np

res = json.load(open(sys.argv[1]))
splits = res["splits"]
names = list(splits[0]["models"])
out = {"n_splits": len(splits), "data": res["data"], "env": res["env"], "models": {}, "paired": {}}


def col(name, key):
    return np.array([s["models"][name][key] for s in splits])


for n in names:
    rec = {}
    for key in ("ndcg@1", "ndcg@3", "ndcg@5", "ndcg@10", "ndcg"):
        if key in splits[0]["models"][n]:
            v = col(n, key)
            rec[key] = {"mean": round(float(v.mean()), 4), "sd": round(float(v.std(ddof=1)), 4),
                        "min": round(float(v.min()), 4), "max": round(float(v.max()), 4)}
    if "sklearn_ndcg@10" in splits[0]["models"][n]:
        rec["max_abs_diff_vs_sklearn@10"] = float(np.abs(col(n, "ndcg@10") - col(n, "sklearn_ndcg@10")).max())
    if "best_epoch" in splits[0]["models"][n]:
        rec["best_epoch_median"] = float(np.median(col(n, "best_epoch")))
    if "best_iteration" in splits[0]["models"][n]:
        rec["best_iteration_median"] = float(np.median(col(n, "best_iteration")))
    out["models"][n] = rec

for arch in ("linear", "mlp"):
    for a, b in (("lambdarank", "ranknet"), ("lambdarank", "pointwise"), ("ranknet", "pointwise"),
                 ("listnet", "pointwise"), ("lambdarank10", "lambdarank"), ("listnet", "lambdarank")):
        for key in ("ndcg@10", "ndcg@1"):
            d = col(f"{arch}/{a}", key) - col(f"{arch}/{b}", key)
            tag = "" if key == "ndcg@10" else " [ndcg@1]"
            out["paired"][f"{arch}: {a} - {b}{tag}"] = {"mean": round(float(d.mean()), 4), "sd": round(float(d.std(ddof=1)), 4),
                                                         "wins": int((d > 0).sum()), "of": len(d)}
d = col("lgbm/lambdarank", "ndcg@10") - col("lgbm/l2", "ndcg@10")
out["paired"]["lgbm: lambdarank - l2"] = {"mean": round(float(d.mean()), 4), "sd": round(float(d.std(ddof=1)), 4),
                                          "wins": int((d > 0).sum()), "of": len(d)}

mass = [s["models"]["linear/ranknet"]["lambda_mass_test"] for s in splits]
out["lambda_mass_at_trained_linear_ranknet"] = {
    k: round(float(np.mean([m[k] if not isinstance(m[k], dict) else 0 for m in mass])), 4)
    for k in ("share_of_pairs_below_10", "share_of_pairs_touching_top3")
}
for meth in ("ranknet", "lambdarank"):
    for k in ("share_pairs_below_10", "share_pairs_touching_top3"):
        v = np.array([m[meth][k] for m in mass])
        out["lambda_mass_at_trained_linear_ranknet"][f"{meth}/{k}"] = {"mean": round(float(v.mean()), 4), "sd": round(float(v.std(ddof=1)), 4)}

json.dump(out, open(sys.argv[2], "w"), indent=1)
print(f"{len(splits)} splits")
for n, r in out["models"].items():
    m = r["ndcg@10"]
    print(f"{n:22s} ndcg@10 {m['mean']:.4f} ± {m['sd']:.4f}  [{m['min']:.3f}, {m['max']:.3f}]", {k: r[k]["mean"] for k in ("ndcg@1", "ndcg@5") if k in r})
for k, v in out["paired"].items():
    print(f"{k:36s} {v['mean']:+.4f} ± {v['sd']:.4f}  wins {v['wins']}/{v['of']}")
print(json.dumps(out["lambda_mass_at_trained_linear_ranknet"], indent=1))
