"""Summarizes the training runs, the KV-cache timings (two runs of the benchmark), the head statistics
and the int8 export into one JSON document.

  python3 summarize.py runs/*.json kvbench.json kvbench-2.json heads.json figure/quantization.json > summary.json
"""

import json
import statistics as st
import sys


def main(paths):
    runs, out = [], {}
    for p in paths:
        d = json.load(open(p))
        if isinstance(d, dict) and "pe" in d:
            runs.append(d)
        elif isinstance(d, dict) and "rows" in d and "shape" in d:
            out.setdefault("kvbench", []).append({"file": p, "shape": d["shape"], "env": d["env"], "rows": [
                {"t": r["t"], "cached_ms_median": 1e3 * st.median(r["cached_s"]),
                 "cached_ms_range": [1e3 * min(r["cached_s"]), 1e3 * max(r["cached_s"])],
                 "full_ms_median": 1e3 * st.median(r["full_s"]),
                 "full_ms_range": [1e3 * min(r["full_s"]), 1e3 * max(r["full_s"])],
                 "ratio_of_medians": st.median(r["full_s"]) / st.median(r["cached_s"])} for r in d["rows"]]})
        elif isinstance(d, list):
            out["heads"] = d
        elif isinstance(d, dict) and "val_int8" in d:
            out["int8"] = {k: d[k] for k in ("bytes_raw", "val_float32", "val_int8")}
    groups = {}
    for r in runs:
        groups.setdefault(r["pe"], []).append(r)
    out["training"] = {}
    for pe, rs in sorted(groups.items()):
        rs.sort(key=lambda r: r["seed"])
        val = [r["val_final"] for r in rs]
        out["training"][pe] = {
            "seeds": [r["seed"] for r in rs], "params": rs[0]["params"],
            "val_stride32": val, "val_mean": st.mean(val), "val_range": [min(val), max(val)],
            "val_nonoverlap": [r["val_nonoverlap"] for r in rs],
            "train_last100": [r["log"][-1]["train"] for r in rs],
            "gnorm_max": [max(x["gnorm_max"] for x in r["log"]) for r in rs],
            "clipped_frac": [r["clipped_frac"] for r in rs],
            "cpu_seconds": [r["cpu_seconds"] for r in rs],
            "evals": {r["seed"]: r["evals"] for r in rs},
            "env": rs[0]["env"],
        }
    json.dump(out, sys.stdout, indent=1)
    print()


if __name__ == "__main__":
    main(sys.argv[1:])
