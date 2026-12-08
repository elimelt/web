"""Summarizes the allreduce_bench.py CSVs: median, fastest and slowest run per
(workers, rate, algorithm, message size). Fails if any run ended with a wrong sum.

  python3 summarize.py ring-ps-n*.csv > summary.json
"""

import csv
import json
import statistics
import sys
from collections import defaultdict

runs = defaultdict(list)
for path in sys.argv[1:]:
    for row in csv.DictReader(open(path)):
        if row["correct"] != "True":
            sys.exit(f"{path}: wrong sum in {row}")
        runs[(int(row["n"]), int(row["rate"]), row["algo"], int(row["bytes"]))].append(float(row["seconds"]))

out = []
for (n, rate, algo, size), xs in sorted(runs.items()):
    out.append({"n": n, "rate": rate, "algo": algo, "bytes": size, "runs": len(xs),
                "median": round(statistics.median(xs), 6), "min": min(xs), "max": max(xs)})
json.dump(out, sys.stdout, indent=0)
print()
