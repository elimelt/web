"""Summarize results/*.jsonl: for each configuration and method, the median
over seeds of each process's median time, with the range of process medians.

    python3 summarize.py results/sweep_people.jsonl results/sweep_fanout.jsonl > summary.txt
"""

import json
import statistics as st
import sys
from collections import defaultdict

ORDER = ["cte_backward", "cte_pinned", "cte_mixed", "cte_forward", "navigational", "document"]


def fmt(s):
    return f"{s * 1e3:.3f}" if s < 10 else f"{s * 1e3:.0f}"


for path in sys.argv[1:]:
    runs = defaultdict(list)
    for line in open(path):
        d = json.loads(line)
        runs[(d["fanout"], d["people"])].append(d)
    print(f"# {path}: milliseconds, median of per-process medians [min, max] over seeds")
    for (f, p), ds in sorted(runs.items()):
        d0 = ds[0]
        print(
            f"fanout={f} people={p} locations={d0['locations']} edges={d0['edges']} seeds={sorted(d['seed'] for d in ds)} "
            f"matches={[d['matches'] for d in ds]} subtree_a={sum(c for _, c in d0['subtree_a_by_depth'])} "
            f"subtree_b={sum(c for _, c in d0['subtree_b_by_depth'])} nav_statements={[d.get('navigational_statements') for d in ds]}"
        )
        for m in ORDER:
            meds = [st.median(d["times_s"][m]) for d in ds if m in d["times_s"]]
            if meds:
                print(f"  {m:14s} {fmt(st.median(meds)):>10s} ms  [{fmt(min(meds))}, {fmt(max(meds))}]")
        auto = {any("AUTOMATIC PARTIAL" in x for x in d["plans"]["cte_backward"]) for d in ds}
        scan = {any(x == "SCAN e" for x in d["plans"]["cte_backward"]) for d in ds}
        print(f"  book plan: automatic partial index in recursive step={sorted(auto)}, full scan of edges={sorted(scan)}")
        mv = [d["move"] for d in ds]
        rel = [st.median(x["relational_s"]) for x in mv]
        doc = [st.median(x["document_s"]) for x in mv]
        print(
            f"  move region: edge rows {[x['edge_rows_updated'] for x in mv]} {st.median(rel) * 1e6:.1f} us [{min(rel) * 1e6:.1f}, {max(rel) * 1e6:.1f}]; "
            f"documents rewritten {[x['documents_rewritten'] for x in mv]} {fmt(st.median(doc))} ms [{fmt(min(doc))}, {fmt(max(doc))}]"
        )
    print()
