"""The four readers of the page's bookshelf: their books, and every vote those can cast.

    python3 export_shelf.py          writes shelf-<reader>.json and shelf-check.json

A vote is the cosine between a liked book and one of its 100 nearest that the
reader has not rated, stored in 1/60,000ths. shelf-check.json holds ranks from
the unrounded scores for 60 random ways of covering books, for the page's test.
"""
import base64
import json
import re
from pathlib import Path

import numpy as np

from data import Data, ranks, titles, votes
from recency import score

HERE = Path(__file__).parent
READERS = [34425, 45478, 38278, 1316]


def short(t):
    t = re.sub(r"\s*\([^()]*(#|Book|Trilogy|Vol)[^()]*\)\s*$", "", " ".join(t.split()))
    head = t.split(": ")[0]
    return head if len(head) >= 4 and len(t) > 30 else t


def main():
    d = Data()
    title, author, _ = titles()
    # score() indexes rows by book, so rows nobody needs stay zero
    need = np.unique(np.concatenate([d.history(u - 1) for u in READERS]))
    s = np.zeros((10_000, 10_000), np.float32)
    s[need] = votes(d.likes, np.ones(d.readers, np.float32), need).toarray()
    check = {}
    for user in READERS:
        x = user - 1
        h, target = d.history(x), int(d.held[x])
        v = s[h].copy()
        v[:, d.rated[x].indices] = 0
        cand = np.nonzero(v.any(0))[0]
        if target not in cand:
            cand = np.append(cand, target)
        place = {int(c): k for k, c in enumerate(cand)}
        unread = 10_000 - d.rated[x].nnz
        flat = []
        for row in v:
            js = np.nonzero(row)[0]
            flat.append(len(js))
            for j in js:
                flat += [place[int(j)], int(round(row[j] * 60_000))]
        out = {
            "reader": user,
            "books": [short(title[j]) for j in h],
            "next": short(title[target]),
            "author": author[target],
            "target": place[target],
            "unread": unread,
            "names": [short(title[j]) for j in cand],
            "votes": base64.b64encode(np.array(flat, "<u2").tobytes()).decode(),
        }
        f = HERE / f"shelf-{user}.json"
        f.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n")
        print(user, len(h), len(cand), f.stat().st_size, flush=True)
        rng = np.random.default_rng(user)
        rows = []

        def one(open_, half=None):
            w = np.array(open_, float)
            if half:
                w = w * 0.5 ** (np.arange(len(h))[::-1] / half)
            v = (w @ s[h])[None]
            rows.append({"open": "".join(str(int(o)) for o in open_), "half": half, "rank": float(ranks(v, d, np.array([x]))[0]), "score": round(float(v[0, target]), 5)})

        n = len(h)
        for keep in (n, 40, 20, 10, 5, 3, 1):
            one(np.arange(n) >= n - keep)
        for half in (1, 2, 10):
            one(np.ones(n), half)
        assert rows[7]["score"] == round(float(score(h, s, 1)[target]), 5)
        for _ in range(50):
            one(rng.random(n) < rng.random())
        check[user] = rows
        print([r["rank"] for r in rows[:10]], flush=True)
    (HERE / "shelf-check.json").write_text(json.dumps(check, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
