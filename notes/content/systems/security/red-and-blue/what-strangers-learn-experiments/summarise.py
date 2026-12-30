"""Writes the figure's data: for each name, the middle of its first n times.

    python3 summarise.py > <the figure's folder>/data.ts
"""

import gzip
import json
import statistics

STEPS = [1, 3, 10, 30, 100, 300, 1000]
print("// Written by summarise.py from times-*.csv.gz: do not edit. Microseconds.")
print("// For each version and each number of tries, the middle time of each name: 20 with an account, then 20 without.")
print(f"export const STEPS = {json.dumps(STEPS)};")
print("export const MIDDLE: Record<string, number[][]> = {")
for version in ("first", "second", "third"):
    with gzip.open(f"times-{version}.csv.gz", "rt") as f:
        rows = [line.split(",") for line in f]
    assert [r[1] for r in rows] == ["1"] * 20 + ["0"] * 20
    print(f"  {version}: [")
    for n in STEPS:
        print("    " + json.dumps([round(statistics.median(map(int, r[2:2 + n])) / 10, 2) for r in rows]) + ",")
    print("  ],")
print("};")
