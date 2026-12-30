"""Data for the page's dial, and the reference its test compares with.

  python export_dial.py goodbooks/ models/ dial.json data.json reference.json

Scores come from inb256-s0, trained without the correction. For each of four
readers data.json holds every book that is among the 50 best at some b (checked at
the dial's settings, plus those next in line), and 1,200 of the others for the
background. The hit curve is that of dial.json, seeds 0 to 2.
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).parent))
import twotower as tt
from dial import B, prepare

READERS = {12: "The Two Towers", 398: "My Sister’s Keeper", 1250: "Cibola Burn", 396: "Johnny Mnemonic"}


def main(books, models, dial, out, ref):
    data = tt.load(f"{books}/ratings.csv")
    d = prepare(data)
    title = pd.read_csv(f"{books}/books.csv").title.str.replace(r"\s+", " ", regex=True).str.strip().values
    z = np.load(f"{models}/inb256-s0.npz")
    likes, rng = d["counts"].astype(int), np.random.default_rng(0)
    readers, check = [], []
    for user, name in READERS.items():
        at = int(np.nonzero(d["users"] == user)[0][0])
        seen, held = d["si"][d["lo"][at]:d["hi"][at]], int(d["held"][at])
        s = np.round((z["V"] @ z["U"][user]).astype(float), 4)
        s[seen] = -np.inf
        order = [np.argsort(-(s + b * np.log(np.maximum(likes, 1))), kind="stable") for b in B]
        near = np.unique(np.concatenate([o[:55] for o in order]))
        first = np.unique(np.concatenate([o[:12] for o in order]))
        others = np.setdiff1d(np.nonzero(np.isfinite(s))[0], near)
        rest = np.sort(rng.choice(others, 1200, replace=False))
        pos = {int(j): k for k, j in enumerate(near)}
        readers.append(dict(
            name=name,
            next=dict(title=title[held], likes=int(likes[held]), score=s[held],
                      rank=[int(np.nonzero(o == held)[0][0]) + 1 for o in order]),
            likes=likes[near].tolist(), score=s[near].tolist(),
            title={pos[int(j)]: title[j] for j in first},
            rest=dict(likes=likes[rest].tolist(), score=np.round(s[rest], 1).tolist())))
        check.append([[pos[int(j)] for j in o[:50]] for o in order])
        print(name, "->", title[held], likes[held], readers[-1]["next"]["rank"][::5])
    r = json.loads(Path(dial).read_text())
    curve = dict(hit=[r[f"inb256-s{k}"]["hit"] for k in range(3)], popularity=r["popularity"]["hit"][0])
    Path(out).write_text(json.dumps(dict(b=B.tolist(), curve=curve, readers=readers), ensure_ascii=False, separators=(",", ":")))
    Path(ref).write_text(json.dumps(check, separators=(",", ":")))


if __name__ == "__main__":
    main(*sys.argv[1:6])
