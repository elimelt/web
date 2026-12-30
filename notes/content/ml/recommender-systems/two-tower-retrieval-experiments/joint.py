"""What one joint feature adds to the two towers: has this reader liked other
books by this author?

  python joint.py goodbooks/ models/ joint.json name [name ...]

Total = score + b * log p + c * log(1 + earlier likes for the author), with b = 1 for
models trained without the correction and 0 for the others. The author is the first
name in books.csv, so co-writers and spellings are missed. c is chosen on one random
half of the readers and the hit rate at 50 is reported on the other. Two ways to use
the feature: over all books, and only to reorder the first 200 by the two towers.
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).parent))
import twotower as tt
from dial import prepare

C = [0, 0.5, 1, 1.5, 2, 3, 4, 6, 8]


def main(books, models, out, *names):
    data = tt.load(f"{books}/ratings.csv")
    d = prepare(data)
    first = pd.read_csv(f"{books}/books.csv").authors.str.split(",").str[0].str.split().str.join(" ")
    author = pd.factorize(first)[0]
    fans = np.zeros((data["n_users"], author.max() + 1), np.float32)
    np.add.at(fans, (data["train_u"], author[data["train_i"]]), 1)
    fans = np.log1p(fans)
    n = len(d["users"])
    tune = np.random.default_rng(0).random(n) < 0.5
    res = dict(c=C, authors=int(author.max() + 1),
               known=float((fans[d["users"], author[d["held"]]] > 0).mean()))
    for name in names:
        z = np.load(f"{models}/{name}.npz")
        b = 0 if "logq" in name or "full" in name else 1
        everywhere, reorder = np.empty((n, len(C)), bool), np.empty((n, len(C)), bool)
        for s in range(0, n, 500):
            us, held = d["users"][s:s + 500], d["held"][s:s + 500]
            S = z["U"][us] @ z["V"].T + np.float32(b) * d["log_p"]
            for k in range(len(us)):
                S[k, d["si"][d["lo"][s + k]:d["hi"][s + k]]] = -np.inf
            rows = np.arange(len(us))
            first200 = S >= np.partition(S, -200, axis=1)[:, -200][:, None]
            A = fans[us][:, author]
            for j, c in enumerate(C):
                T = S + np.float32(c) * A
                everywhere[s:s + 500, j] = (T > T[rows, held][:, None]).sum(1) < 50
                T[~first200] = -np.inf
                reorder[s:s + 500, j] = first200[rows, held] & ((T > T[rows, held][:, None]).sum(1) < 50)
        r = {}
        for lab, h in (("all", everywhere), ("reorder200", reorder)):
            k = int(h[tune].mean(0).argmax())
            r[lab] = dict(c=C[k], without=float(h[~tune, 0].mean()), with_=float(h[~tune, k].mean()))
        res[name] = r
        print(name, json.dumps(r), flush=True)
    print(res["known"], res["authors"])
    Path(out).write_text(json.dumps(res, indent=1))


if __name__ == "__main__":
    main(*sys.argv[1:])
