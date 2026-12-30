#!/usr/bin/env python3
"""Write the price figure's data from the recorded results.

  python3 gen_data.py > ../../../../src/figures/systems/kubernetes/vms-and-sandboxes/price/data.json

For each operation of bench.c timed in pods (syscalls.jsonl): ns per operation
under runc and under gVisor, as the median of the 3 runs' medians, and the
smallest and largest run median under gVisor.
"""
import collections
import json
import pathlib
import statistics

here = pathlib.Path(__file__).parent
runs = collections.defaultdict(lambda: collections.defaultdict(list))
for line in open(here / "syscalls.jsonl"):
    r = json.loads(line)
    runs[r["op"], r["runtime"]][r["run"]].append(r["ns"])
medians = {k: sorted(statistics.median(v) for v in by_run.values()) for k, by_run in runs.items()}

out = {}
for op in dict.fromkeys(op for op, _ in medians):
    runc, gvisor = medians[op, "runc"], medians[op, "gvisor"]
    out[op] = {"runc": round(statistics.median(runc), 1), "gvisor": round(statistics.median(gvisor), 1),
               "low": round(gvisor[0], 1), "high": round(gvisor[-1], 1)}
print("{\n" + ",\n".join(f"  {json.dumps(k)}: {json.dumps(v)}" for k, v in out.items()) + "\n}")
