"""Summarizes the runs of modes_bench.py into one JSON file.

For each configuration, the per-run medians are combined: the median over
runs is reported with the smallest and largest per-run median.

    python -I summarize.py jac_*.jsonl mlp_*.jsonl residuals.jsonl > modes_summary.json
"""
import json
import statistics
import sys
from collections import defaultdict


def main(paths):
    jac, mlp, res, meta = defaultdict(list), defaultdict(list), [], None
    for p in paths:
        for line in open(p):
            d = json.loads(line)
            if d.get("meta"):
                meta = meta or d
            elif d["part"] == "jac":
                jac[(d["sweep"], d["n"], d["m"], d["method"])].append(d)
            elif d["part"] == "mlp":
                mlp[d["method"]].append(d)
            elif d["part"] == "residuals":
                res.append(d)

    def agg(rows):
        meds = [r["median_s"] for r in rows]
        return {"median_s": statistics.median(meds), "lo_s": min(meds), "hi_s": max(meds), "runs": len(meds)}

    out = {"meta": meta, "jac": [], "mlp": {}, "residuals": res}
    for (sweep, n, m, method), rows in sorted(jac.items(), key=lambda kv: (kv[0][0], kv[0][1], kv[0][2], kv[0][3])):
        out["jac"].append({"sweep": sweep, "n": n, "m": m, "method": method, **agg(rows),
                           "max_rel_diff_vs_jacrev": max(r["max_rel_diff_vs_jacrev"] for r in rows)})
    for method, rows in mlp.items():
        out["mlp"][method] = {**agg(rows), "n_params": rows[0]["n_params"]}
    # per-run ratios for the scalar-loss MLP
    runs = sorted({r["run"] for rows in mlp.values() for r in rows})
    by = {(r["method"], r["run"]): r["median_s"] for rows in mlp.values() for r in rows}
    ratios = defaultdict(list)
    for run in runs:
        ratios["value_and_grad/loss"].append(by[("value_and_grad", run)] / by[("loss", run)])
        ratios["jvp/loss"].append(by[("jvp", run)] / by[("loss", run)])
        ratios["hvp/value_and_grad"].append(by[("hvp", run)] / by[("value_and_grad", run)])
    out["mlp_ratios"] = {k: {"median": statistics.median(v), "lo": min(v), "hi": max(v)} for k, v in ratios.items()}
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main(sys.argv[1:])
