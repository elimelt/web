"""Replay every converted trace through the CML with and without Venus's
optimizations and write results.json.

Usage: python3 summarize.py TRACEDIR results.json
TRACEDIR holds <workload>-<run>.ops.jsonl from strace2ops.py.
"""
import glob
import json
import os
import re
import sys

from cml import CML, load


def main(tracedir, out):
    runs = []
    for path in sorted(glob.glob(os.path.join(tracedir, "*.ops.jsonl*"))):
        m = re.match(r"(\w+)-(\d+)\.ops\.jsonl", os.path.basename(path))
        ops = load(path)
        plain, opt = CML(opts=False), CML(opts=True)
        for op in ops:
            plain.apply(op)
            opt.apply(op)
        surv = opt.surviving()
        runs.append({
            "workload": m.group(1), "run": int(m.group(2)), "operations": len(ops),
            "unoptimized_records": len(plain.surviving()),
            "optimized_records": len(surv),
            "reduction": round(1 - len(surv) / len(plain.surviving()), 4),
            "stores_unoptimized": sum(r.op == "store" for r in plain.surviving()),
            "stores_optimized": sum(r.op == "store" for r in surv),
            "surviving_by_op": dict(sorted(__import__("collections").Counter(r.op for r in surv).items())),
            "cancelled_by_op": dict(sorted(opt.cancelled.items())),
        })
    with open(out, "w") as f:
        json.dump(runs, f, indent=1)
    for r in runs:
        print(f'{r["workload"]:6} {r["run"]}  ops {r["operations"]:5}  log {r["unoptimized_records"]:5} -> {r["optimized_records"]:5}'
              f'  ({100 * r["reduction"]:.1f}% fewer)  stores {r["stores_unoptimized"]} -> {r["stores_optimized"]}')


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
