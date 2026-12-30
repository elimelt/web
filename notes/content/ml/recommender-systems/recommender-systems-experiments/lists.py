"""The figure with two lists.  python3 lists.py ratings.csv books.csv filled.npz ease.npz [readers]

Without a reader: prints twelve drawn at random. With their numbers: the figure's data as JSON.
"""
import json, re, sys
import numpy as np
import pandas as pd
from common import last_liked, load

u, i, r = load(sys.argv[1])
b = pd.read_csv(sys.argv[2]).set_index("book_id")
name = lambda j: re.sub(r"\s*\([^()]*(#|, )[^()]*\)\s*$", "", b.title[j + 1])
author = lambda j: b.authors[j + 1].split(",")[0]
F, E = np.load(sys.argv[3]), np.load(sys.argv[4])
filled, every, users = F["vectors,_filled_cells"], next(E[k] for k in E.files if k.startswith("ease,_rated")), F["users"]


share = {k: np.bincount(v.ravel(), minlength=10000) / len(v) for k, v in (("filled", filled), ("every", every))}


def show(q):
    x = users[q]
    mine = np.nonzero(u == x)[0]
    last = last_liked(u, r, mine)[x]
    liked = [int(i[k]) for k in mine if r[k] >= 4 and k != last]
    pair = lambda js: [[name(j), author(j)] for j in js]
    return dict(reader=int(x) + 1, rated=len(mine) - 1, liked=len(liked), recent=pair(liked[-10:]),
                next=pair([int(i[last])])[0], filled=pair(filled[q]), every=pair(every[q]))


def five(q, k, lists):
    return [[name(j), round(float(share[k][j]), 4)] for j in lists[q][:5]]


if len(sys.argv) > 5:
    out = []
    for q in np.searchsorted(users, np.array(sys.argv[5:], int) - 1):
        s = show(q)
        out.append(dict(reader=s["reader"], liked=s["liked"], recent=[t for t, _ in s["recent"][-5:]],
                        filled=five(q, "filled", filled), every=five(q, "every", every)))
    print(json.dumps(out, ensure_ascii=False, indent=1))
else:
    for q in np.random.default_rng(0).choice(len(users), 12, replace=False):
        s = show(q)
        print(f"\n== reader {s['reader']}, rated {s['rated']}, liked {s['liked']}; next: {s['next']}")
        for k in ("recent", "filled", "every"):
            print(f"{k:7}", " | ".join(t for t, _ in s[k]))
