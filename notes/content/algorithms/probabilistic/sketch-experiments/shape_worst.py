"""Whom the worst page met, in each of the 20 tables with 2 rows of 2,048.

Same views and same seeds as shape.py. Prints the largest error, sorted, and
which of the three most read pages were in the worst page's two cells.
Run: python3 shape_worst.py > shape_worst.txt      (2 s)
"""
from pathlib import Path
import numpy as np

counts = np.loadtxt(Path(__file__).parent / "en13_counts.txt", dtype=np.int64)
counts = counts[np.argsort(-counts[:, 0])]
views = np.repeat(counts[:, 0], counts[:, 1])        # one entry per page, largest first
print("most read:", *views[:3])

lines = []
for seed in range(20):
    rng = np.random.default_rng(1000 * seed + 2)
    cells = [rng.integers(0, 2048, len(views)) for _ in range(2)]
    # the hashes are drawn in the order that shape.py draws them
    got = [np.bincount(c, views, 2048)[c] for c in cells]
    errors = np.minimum(*got) - views
    worst = int(errors.argmax())
    met = [[p + 1 for p in range(3) if c[p] == c[worst]] for c in cells]
    lines.append((int(errors[worst]), met))
for error, met in sorted(lines):
    print(f"{error:>7}  row 1: {met[0] or '-'}  row 2: {met[1] or '-'}")
