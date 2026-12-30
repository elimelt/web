"""What 30 routers in London say about 128.208.0.0/16.

london-paths.csv is RIPEstat's looking glass for collector RRC01 (London),
read on 29 December 2026 at 00:02 UTC:
https://stat.ripe.net/data/looking-glass/data.json?resource=128.208.0.0/16

    python3 count_paths.py
"""

import collections
import csv
import os

rows = list(csv.DictReader(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "london-paths.csv"))))
paths = [[int(x) for x in r["as_path"].split()] for r in rows]
into = collections.Counter()
twice = collections.Counter()
for p in paths:
    first = p.index(101)
    into[p[first - 1]] += 1
    twice[p[first - 1]] += p.count(101) == 2
print(len(paths), "routes,", len({tuple(p) for p in paths}), "different paths")
print("network before 101:", dict(into))
print("101 written twice:", dict(twice))
print("different networks per path:", sorted(collections.Counter(len(set(p)) for p in paths).items()))
