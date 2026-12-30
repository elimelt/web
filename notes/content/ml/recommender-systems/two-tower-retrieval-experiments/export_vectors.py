"""The three vectors of the page's second figure: one reader and two books of
inb256-s0, with the logarithm of each book's share of the likes.

  python export_vectors.py goodbooks/ models/ vectors.json
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

books, models, out = sys.argv[1:4]
title = pd.read_csv(f"{books}/books.csv").title.str.strip()
z = np.load(f"{models}/inb256-s0.npz")
log_p = np.log(np.maximum(z["counts"], 1) / z["counts"].sum())
row = lambda v: np.round(v.astype(float), 3).tolist()
res = dict(user=row(z["U"][12]), books=[])
for name in ("Life and Times of Michael K", "The Return of the King (The Lord of the Rings, #3)"):
    j = int(np.nonzero((title == name).values)[0][0])
    res["books"].append(dict(title=name.split(" (")[0], vector=row(z["V"][j]), logP=round(float(log_p[j]), 3),
                             score=round(float(z["U"][12] @ z["V"][j]), 3)))
Path(out).write_text(json.dumps(res))
print([(b["title"], b["score"], b["logP"]) for b in res["books"]])
