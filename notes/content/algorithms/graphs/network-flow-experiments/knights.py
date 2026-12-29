"""The broken board in network-flows.mdx: tries every set of cells, and checks the
answer with the flow network of the text.

    python3 knights.py
"""

from collections import Counter

from max_flow import max_flow

HOLES = {(0, 2), (1, 1), (1, 3), (2, 1), (2, 3)}
CELLS = [(r, c) for r in range(5) for c in range(5) if (r, c) not in HOLES]
ATTACKS = [[abs((p[0] - q[0]) * (p[1] - q[1])) == 2 for q in CELLS] for p in CELLS]
NEAR = [sum(1 << j for j, hit in enumerate(row) if hit) for row in ATTACKS]

ends, twelve = Counter(), []
for cells in range(1 << len(CELLS)):
    covered, rest = cells, cells
    while rest:
        i = (rest & -rest).bit_length() - 1
        rest &= rest - 1
        if NEAR[i] & cells:
            break
        covered |= NEAR[i]
    else:
        size = cells.bit_count()
        ends[size] += covered == (1 << len(CELLS)) - 1
        if size == 12:
            twelve.append(cells)

print("placements that no knight can be added to, by size:", {k: n for k, n in sorted(ends.items()) if n})
print("in all:", sum(ends.values()))
for r in range(5):
    print(" ".join("#" if (r, c) in HOLES else "N" if twelve[0] >> CELLS.index((r, c)) & 1 else "." for c in range(5)))

dark = [i for i, cell in enumerate(CELLS) if sum(cell) % 2]
light = [i for i, cell in enumerate(CELLS) if not sum(cell) % 2]
arrows = [("s", i, 1) for i in dark] + [(i, "t", 1) for i in light] + [(i, j, 99) for i in dark for j in light if ATTACKS[i][j]]
flow, inside = max_flow(arrows, "s", "t")
empty = {i for i in dark if i not in inside} | {i for i in light if i in inside}
assert len(twelve) == 1 and max(ends) == len(CELLS) - flow == 12
assert empty == {i for i in range(len(CELLS)) if not twelve[0] >> i & 1}
print("largest flow:", flow, "cells left empty by its wall:", sorted(CELLS[i] for i in empty))
