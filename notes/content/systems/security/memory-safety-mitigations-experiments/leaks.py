"""leaks.py: from 20,000 recorded runs per build, how many places each region
can be in, alone and once another region's address is known. Prints leaks.json.

A region alone, or its distance to a leaked one, takes some number of evenly
spaced values: range / spacing + 1. A leak can also help by way of a third
region, so the last step takes the best route through any of them."""
import gzip, json, math
from functools import reduce

NAMES = ["program", "heap", "stack", "argv", "mmap", "libc", "vdso", "malloc"]

def places(values):
    low = min(values)
    step = reduce(math.gcd, (v - low for v in values), 0)
    return (max(values) - low) // step + 1 if step else 1

out = {"names": NAMES}
for build in ("pie", "nopie"):
    with gzip.open(f"samples_probe_{build}.txt.gz", "rt") as f:
        rows = [[int(x, 16) for x in line.split()] for line in f]
    r = range(len(NAMES))
    gap = [[1 if i == j else places([x[j] - x[i] for x in rows]) for j in r] for i in r]
    alone = [places([x[j] for x in rows]) for j in r]
    alone = [min(alone[j], *(alone[k] * gap[k][j] for k in r)) for j in r]
    left = [[min(alone[j], gap[i][j], *(gap[i][k] * gap[k][j] for k in r)) for j in r] for i in r]
    bits = lambda n: round(math.log2(n), 1)
    out[build] = {"runs": len(rows), "alone": [bits(n) for n in alone], "left": [[bits(n) for n in x] for x in left],
                  "seen": [[len({x[j] - x[i] for x in rows}) for j in r] for i in r]}
print(json.dumps(out))
