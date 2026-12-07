"""Mean and range over seeds for each configuration in a sweep's JSON lines.

Usage: python -I summarize.py <sweep.jsonl> [<out.json>]
"""
import json, sys
from collections import defaultdict

rows = [json.loads(l) for l in open(sys.argv[1])]
groups = defaultdict(list)
for r in rows:
    groups[(r["sg"], r["dim"], r["window"], r["negative"], r["epochs"])].append(r)
keys = ["analogy", "semantic", "syntactic", "acc_noexcl", "top_is_query", "ws353", "simlex", "train_cpu_s"]
out = []
print(f"{'arch':5} {'dim':>3} {'win':>3} {'neg':>3} {'n':>2}  " + "  ".join(f"{k:>18}" for k in keys))
for g, rs in sorted(groups.items()):
    row = dict(arch="sg" if g[0] else "cbow", dim=g[1], window=g[2], negative=g[3], epochs=g[4], seeds=len(rs))
    cells = []
    for k in keys:
        v = [r[k] for r in rs]
        row[k] = dict(mean=sum(v) / len(v), min=min(v), max=max(v))
        cells.append(f"{sum(v)/len(v):7.3f} [{min(v):.3f},{max(v):.3f}]" if k != "train_cpu_s" else f"{sum(v)/len(v):7.1f} [{min(v):.0f},{max(v):.0f}]")
    out.append(row)
    print(f"{row['arch']:5} {g[1]:>3} {g[2]:>3} {g[3]:>3} {len(rs):>2}  " + "  ".join(f"{c:>18}" for c in cells))
if len(sys.argv) > 2:
    json.dump(dict(questions=rows[0]["n_sem"] + rows[0]["n_syn"], n_sem=rows[0]["n_sem"], n_syn=rows[0]["n_syn"],
                   ws353_oov_pct=rows[0]["ws353_oov"], simlex_oov_pct=rows[0]["simlex_oov"], vocab=rows[0]["vocab"],
                   configs=out), open(sys.argv[2], "w"), indent=1)
