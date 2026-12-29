"""Runs the MovieLens notebook's own cells on goodbooks-10k, with the bestseller list beside it.

  python notebook_on_goodbooks.py notebook.ipynb goodbooks/ [seed ...]

MovieLens itself couldn't be downloaded on this machine. The stand-in has the shape of
MovieLens 100K: 943 readers drawn at random and the 1,682 books they rated most, with the
file's order in place of the timestamp. Nothing in the cells is changed but the two that
load the data and the seed.
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).parent))
from bestsellers import bestseller_recall

cells = ["".join(c["source"]) for c in json.loads(Path(sys.argv[1]).read_text())["cells"] if c["cell_type"] == "code"]
r = pd.read_csv(f"{sys.argv[2]}/ratings.csv")
r["timestamp"] = np.arange(len(r))
for seed in map(int, sys.argv[3:] or [7]):
    users = np.random.default_rng(seed).choice(r.user_id.unique(), 943, replace=False)
    some = r[r.user_id.isin(users)]
    some = some[some.book_id.isin(some.book_id.value_counts().index[:1682])]
    ratings = some.rename(columns={"book_id": "item_id"}).reset_index(drop=True)
    ns = dict(ratings=ratings, items=ratings[["item_id"]].drop_duplicates())
    imports = cells[0].replace("import matplotlib.pyplot as plt\n", "").replace("SEED = 7", f"SEED = {seed}")
    exec(imports, ns)
    ns["print"] = lambda *a, **k: None
    for c in (c for c in cells if c.startswith(("positives =", "class TwoTower", "device =", "def evaluate"))):
        exec(c, ns)
    n = len(ratings), len(ns["train"]), len(ns["test_pairs"])
    pop = bestseller_recall(ns["train_item"], ns["test_pairs"], ns["positives_by_user"], ns["num_items"])
    print(f"seed {seed}: ratings {n[0]}, likes {n[1]}, tested {n[2]}: notebook {ns['recall_at_10']:.4f}, bestsellers {pop:.4f}", flush=True)
