"""Median, min and max of the GoBGP runs in results/*.json.

    python3 summarize_gobgp.py results/*.json > gobgp_summary.json
"""

import json
import statistics
import sys


def summary(xs):
    return {"median": statistics.median(xs), "min": min(xs), "max": max(xs)}


def main():
    out = []
    for path in sys.argv[1:]:
        d = json.load(open(path))
        runs = d["runs"]
        row = {"topo": d["topo"], "policy": d["policy"], "gobgpd": d["gobgpd"], "runs": len(runs),
               "all_empty_after_withdraw": all(r["empty_after_down"] for r in runs)}
        for phase, name in (("up", "announce"), ("down", "withdraw")):
            row[name] = {k: summary([r[phase][k] for r in runs]) for k in ("updates", "withdrawals", "converge_ms")}
        out.append(row)
    json.dump(out, sys.stdout, indent=1)


if __name__ == "__main__":
    main()
