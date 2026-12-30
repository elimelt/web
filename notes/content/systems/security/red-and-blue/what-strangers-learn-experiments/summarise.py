"""Reads the seven runs and writes what the note says and draws of them.

    python3 summarise.py > <the figure's folder>/data.ts

counts.txt, beside this file, is the same as a table. For each run, version and
number of tries: the middle of each name's first n times, and then, of the 400
pairs of a name with an account and a name without, in how many the one with
the account took longer. If times said nothing that would be 200 on average,
and within 72 of it in 19 runs of 20 (the rank-sum test's normal
approximation: standard deviation sqrt(20 * 20 * 41 / 12) = 37).
"""

import gzip
import json
from statistics import median

RUNS = range(1, 8)
STEPS = [1, 3, 10, 30, 100, 300, 500]
VERSIONS = ("first", "second", "third")
FROM, TO = -50, 75  # the stretch of time that the figure draws, in microseconds

pairs, places, gaps = {}, {}, {}
for run in RUNS:
    with gzip.open(f"times-{run}.csv.gz", "rt") as f:
        rows = [line.strip().split(",") for line in f]
    for version in VERSIONS:
        own = [r for r in rows if r[0] == version]
        assert [r[2] for r in own] == ["1"] * 20 + ["0"] * 20
        assert {len(r) for r in own} == {3 + STEPS[-1]}
        for n in STEPS:
            middle = [median(map(int, r[3:3 + n])) / 10 for r in own]
            has, none = middle[:20], middle[20:]
            zero = median(none)
            pairs.setdefault(version, []).append(sum(a > b for a in has for b in none))
            gaps.setdefault(version, []).append(median(has) - zero)
            # Half microseconds are finer than the drawing. 999 and -999 are outside of it.
            places.setdefault(version, []).append(
                [-999 if m - zero < FROM else 999 if m - zero > TO else round(2 * (m - zero)) / 2 for m in middle])

print("// Written by summarise.py from times-*.csv.gz: do not edit.")
print(f"export const STEPS = {json.dumps(STEPS)};")
print(f"export const SPAN = {json.dumps([FROM, TO])} as const;")
print("/** For each version, run after run and in each run one number for each step: pairs of 400. */")
print(f"export const PAIRS: Record<string, number[]> = {json.dumps(pairs)};")
print("/** In the same order: 20 names with an account, then 20 without, in microseconds from the middle of those without. */")
print(f"export const PLACES: Record<string, number[][]> = {json.dumps(places).replace('.0,', ',').replace('.0]', ']')};")

with open("counts.txt", "w") as f:
    print("Pairs of 400 in which the name with an account took longer; chance: 128 to 272 in 19 of 20 runs.", file=f)
    print(f"{'':10}{'tries':>8}" + "".join(f"{n:>8}" for n in STEPS) + f"{'gap at 500, us':>18}", file=f)
    for version in VERSIONS:
        for i, run in enumerate(RUNS):
            part = slice(i * len(STEPS), (i + 1) * len(STEPS))
            print(f"{version:<10}{'run ' + str(run):>8}" + "".join(f"{p:>8}" for p in pairs[version][part])
                  + f"{gaps[version][part][-1]:>18.1f}", file=f)
