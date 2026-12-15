"""Collects the raw outputs into results.json, the numbers the note quotes.

    python3 cp_summarize.py raw results.json
"""

from __future__ import annotations

import json
import statistics
import sys
from pathlib import Path


def main():
    raw, out = Path(sys.argv[1]), sys.argv[2]
    m = json.loads((raw / "measure.json").read_text())
    w = json.loads((raw / "work.json").read_text())
    t = json.loads((raw / "timing.json").read_text())
    cases = []
    for r in m["results"]:
        work = r["work_per_rank"]
        mean = sum(work) / len(work)
        case = {
            "scheme": r["scheme"],
            "layout": r["layout"],
            "mask": r["mask"],
            "dtype": r["dtype"],
            "max_abs_err": max(r["max_abs_err"].values()),
            "recv_bytes_rank0": r["recv_bytes_per_rank"][0],
            "bytes_match_formula_all_ranks": r["bytes_match"],
            "work_per_rank": work,
            "work_max_over_mean": round(max(work) / mean, 4),
        }
        if r["steps_per_rank"]:
            sp = r["steps_per_rank"]
            N = len(sp)
            ent = [[sp[k][i]["entries"] for k in range(N)] for i in range(N)]
            til = [[sp[k][i]["tiles"] for k in range(N)] for i in range(N)]
            case["ring_critical_entries"] = sum(max(e) for e in ent)
            case["mean_entries"] = sum(map(sum, ent)) / N
            case["ring_critical_tiles64"] = sum(max(x) for x in til)
            case["mean_tiles64"] = sum(map(sum, til)) / N
        cases.append(case)
    timing = {}
    for kind in ("contiguous", "zigzag", "striped"):
        walls = [row["wall_s"] for row in t["rows"] if row["layout"] == kind]
        timing[kind] = {"median_wall_s": round(statistics.median(walls), 3), "min_wall_s": round(min(walls), 3), "max_wall_s": round(max(walls), 3), "tiles_per_rank": t["rows"][[r["layout"] for r in t["rows"]].index(kind)]["tiles"]}
    ratios = []
    for rep in sorted({row["repeat"] for row in t["rows"]}):
        by = {row["layout"]: row["wall_s"] for row in t["rows"] if row["repeat"] == rep}
        ratios.append(by["contiguous"] / by["zigzag"])
    timing["contiguous_over_zigzag_per_repeat"] = [round(x, 3) for x in ratios]
    docs = {}
    for key in ("docs_S16384", "docs_S65536"):
        docs[key] = {
            "sequences": w[key]["sequences"],
            "by_N": {N: {k: {kk: round(vv, 4) for kk, vv in v.items()} for k, v in agg.items()} for N, agg in w[key]["by_N"].items()},
        }
    res = {
        "meta": m["meta"],
        "cases": cases,
        "ulysses_head_limit": m["ulysses_head_limit"],
        "closed_form_cases_checked": w["closed_form_cases"],
        "real_documents": {"commit": w["commit"], "documents": w["docs_S65536"]["documents"], "tokens": w["docs_S65536"]["tokens"], "length_quantiles": w["doc_length_quantiles"], **docs},
        "timing": {"S": t["S"], "H": t["H"], "D": t["D"], "tile": t["T"], **timing},
    }
    Path(out).write_text(json.dumps(res, indent=1))
    print(json.dumps(res["timing"], indent=1))


if __name__ == "__main__":
    main()
