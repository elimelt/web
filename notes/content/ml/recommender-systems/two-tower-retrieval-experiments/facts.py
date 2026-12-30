"""Small counts the page quotes.

  python facts.py goodbooks/
"""
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).parent))
import twotower as tt
from dial import prepare

data = tt.load(f"{sys.argv[1]}/ratings.csv")
d = prepare(data)
u, i, n = data["train_u"], data["train_i"], len(data["train_u"])
rare = d["bucket"] == 2

best = np.argsort(-d["counts"], kind="stable")[:50]
print(f"hits at 50, one identical list for everybody: {np.isin(d['held'], best).mean():.4f}")

likes = {k: set(v) for k, v in pd.Series(i).groupby(u)}
rng = np.random.default_rng(0)
wrong = shared = same = 0
for _ in range(100):
    b = rng.choice(n, 256, replace=False)
    for r in b:
        others = np.delete(i[b], np.nonzero(b == r)[0])
        known = np.array([x in likes[u[r]] for x in others])
        same += (others == i[r]).sum()
        shared += (known & (others != i[r])).sum()
        wrong += len(others)
print(f"of {wrong // 100} wrong answers per batch: same book {same / 100:.0f}, another book this reader liked {shared / 100:.0f} ({shared / wrong:.1%})")

gap = n / 256 / np.median(d["counts"][rare])
seen = 10 * np.median(d["counts"][rare])
print(f"typical rare book: every {gap:.0f} steps, {seen:.0f} sightings in ten epochs, {0.99 ** seen:.2f} of the start value left")
for start in (10_000, 10_000 / 256):
    est = 0.99 ** seen * start + (1 - 0.99 ** seen) * gap
    print(f"  started at {start:.0f}: estimate {est:.0f} steps, {est / gap:.2f} times the truth")

r = pd.read_csv(f"{sys.argv[1]}/ratings.csv")
total = np.bincount(r.book_id[r.rating >= 4], minlength=data["n_items"] + 1)[1:]
books = pd.read_csv(f"{sys.argv[1]}/books.csv").sort_values("book_id")
for t in ("Nemesis Games", "The Return of the King"):
    j = np.nonzero(books.title.str.startswith(t).values)[0][0]
    print(f"{books.title.values[j]}: {d['counts'][j]:.0f} likes in training, {total[j]} in the whole file")
w = books.ratings_count.values
print(f"Goodreads ratings: median rare book {np.median(w[rare]):.0f}, least rated of all {w.min()}")
