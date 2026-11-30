"""Summarizes the raw runs of run_all.sh into results.json and a text table.

  python3 summarize.py RAW_DIR   (writes results.json, prints one line per configuration)
"""

import glob
import json
import os
import statistics as st
import sys

raw = sys.argv[1] if len(sys.argv) > 1 else "raw"
runs = []
for f in glob.glob(os.path.join(raw, "*.json")):
    r = json.load(open(f))
    # Files named stagger-* spread first requests over 1 s (--stagger-ms 1000).
    r["stagger_ms"] = 1000 if os.path.basename(f).startswith("stagger-") else 0
    runs.append(r)
groups = {}
for r in runs:
    groups.setdefault((r["mode"], r["algo"], r["n"], r["stagger_ms"]), []).append(r)

K = {3: 2, 7: 3, 13: 4, 21: 5, 31: 6}


def textbook(algo, n, mode):
    return {
        "central": 3, "ra": 2 * (n - 1), "lamport": 3 * (n - 1), "lamport-opt": 3 * (n - 1),
        "ring": 1 if mode == "heavy" else n, "maekawa": 3 * (K[n] - 1),
    }.get(algo)


out = []
for (mode, algo, n, stagger), rs in sorted(groups.items()):
    d = rs[0]["delay_ms"] + rs[0]["jitter_ms"] / 2
    row = {"mode": mode, "algo": algo, "n": n, "stagger_ms": stagger, "runs": len(rs), "mean_link_delay_ms": d}
    row["deadlocked_runs"] = sum(r["deadlock"] for r in rs)
    row["overlaps"] = sum(r["overlaps"] for r in rs)
    ok = [r for r in rs if not r["deadlock"]]
    if ok:
        mpe = [r["msgs_per_entry"] for r in ok]
        row["msgs_per_entry_median"] = round(st.median(mpe), 2)
        row["msgs_per_entry_range"] = [round(min(mpe), 2), round(max(mpe), 2)]
        row["textbook"] = textbook(algo, n, mode)
        if mode == "heavy":
            med = [st.median(r["sync_gaps_ms"]) / d for r in ok if r["sync_gaps_ms"]]
            row["sync_delay_D_median"] = round(st.median(med), 2)
            row["sync_delay_D_range"] = [round(min(med), 2), round(max(med), 2)]
        else:
            med = [st.median(r["response_ms"]) / d for r in ok]
            row["response_D_median"] = round(st.median(med), 2)
            row["response_D_range"] = [round(min(med), 2), round(max(med), 2)]
    else:
        row["entries_before_deadlock"] = sorted(r["entries"] for r in rs)
    if algo == "maekawa-basic":
        row["entries_before_deadlock"] = sorted(r["entries"] for r in rs)
        row["entries_target"] = 4 * n
    if algo == "maekawa" and mode == "heavy":
        kinds = {}
        for r in ok:
            for k, v in r["by_kind"].items():
                kinds[k] = kinds.get(k, 0) + v
        tot = sum(r["entries"] for r in ok)
        row["per_entry_by_kind"] = {k: round(v / tot, 2) for k, v in sorted(kinds.items())}
    out.append(row)

json.dump(out, open(os.path.join(os.path.dirname(__file__) or ".", "results.json"), "w"), indent=1)
for row in out:
    print(json.dumps(row))
