"""Independent reference for the NUMA placement figure. Solves the same fluid
model by a different method: in each round, bisection on the common fill
level finds where the first resource saturates, and the threads using it are
frozen there. Writes numa-placement.fixture.json with random placements and
their rates, which test/numa-placement.test.mjs compares with model.ts.

    python3 numa-placement.gen.py
"""

import json
import random
from pathlib import Path

F = [0.9, 0.9, 0.2, 0.2, 0.5, 0.5]
DATA = [0, 1, 2, 3, 4, 4]
BLOCKS = 4
SLIT = [[10, 21], [21, 10]]
B, MEM, LINK = 10.0, 20.0, 10.0
CORES_PER_NODE = 4


def solve(core, pages):
    n = len(F)
    count = {c: core.count(c) for c in core}
    caps, rows = [], []
    for i in range(n):
        home = core[i] // CORES_PER_NODE
        frac = [sum(1 for b in pages[DATA[i]] if b == m) / BLOCKS for m in (0, 1)]
        cost = sum(frac[m] * SLIT[home][m] / 10 for m in (0, 1))
        caps.append((1 / count[core[i]]) / (1 - F[i] + F[i] * cost))
        rows.append([F[i] * B * frac[0], F[i] * B * frac[1], sum(F[i] * B * frac[m] for m in (0, 1) if m != home)])
    capacity = [MEM, MEM, LINK]
    rate = [None] * n

    def load(r, lam):
        return sum((rate[i] if rate[i] is not None else lam * caps[i]) * rows[i][r] for i in range(n))

    while any(x is None for x in rate):
        if all(load(r, 1.0) <= capacity[r] + 1e-12 for r in range(3)):
            for i in range(n):
                if rate[i] is None:
                    rate[i] = caps[i]
            break
        lo, hi = 0.0, 1.0
        for _ in range(200):
            mid = (lo + hi) / 2
            if all(load(r, mid) <= capacity[r] for r in range(3)):
                lo = mid
            else:
                hi = mid
        full = [r for r in range(3) if load(r, lo) >= capacity[r] * (1 - 1e-9)]
        for i in range(n):
            if rate[i] is None and any(rows[i][r] > 0 for r in full):
                rate[i] = lo * caps[i]
    loads = [sum(rate[i] * rows[i][r] for i in range(n)) for r in range(3)]
    return dict(rate=[round(x, 9) for x in rate], mem=[round(x, 9) for x in loads[:2]], link=round(loads[2], 9))


def main():
    rng = random.Random(20261222)
    cases = []
    while len(cases) < 300:
        core = [rng.randrange(8) for _ in F]
        if max(core.count(c) for c in core) > 3:
            continue
        pages = [[rng.randrange(2) for _ in range(BLOCKS)] for _ in range(5)]
        cases.append(dict(core=core, pages=pages, **solve(core, pages)))
    Path(__file__).with_name("numa-placement.fixture.json").write_text(json.dumps(dict(cases=cases)) + "\n")


main()
