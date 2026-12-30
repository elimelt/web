"""Hit rates with every liked book counted alike, and with old ones fading.

    python3 measure.py [cosine|walks|ease ...]     writes results-<name>.json

Each book votes for its 100 nearest, as on the page's shelf; neighbours.py tunes that.
10,000 readers are reported on. Half-lives are chosen on 10,000 others.
"""
import json
import sys
from pathlib import Path

import numpy as np
import scipy.linalg
import scipy.sparse as sp

from data import BOOKS, Data, ranks, titles, votes

HERE = Path(__file__).parent
HALF = [None, 200, 100, 50, 20, 10, 5, 3, 2, 1, 0.5, 0.25]


def similarity(name, d):
    if name == "cosine":
        return votes(d.likes, np.ones(d.readers, np.float32))
    if name == "walks":
        read = np.maximum(np.asarray(d.likes.sum(1)).ravel(), 1)
        return votes(d.likes, (1 / read).astype(np.float32))
    # EASE (Steck 2019): the item-to-item weights that best rebuild each reader
    # from their other books, in closed form with one ridge penalty
    g = (d.likes.T @ d.likes).toarray().astype(np.float32)
    g[np.diag_indices(BOOKS)] += 200
    p = scipy.linalg.inv(g, overwrite_a=True)
    p /= -np.diag(p).copy()
    np.fill_diagonal(p, 0)
    return p


def run(d, users, similar, half=None, keep=None, order=None, drop=None):
    """Ranks of the held-out books. order: a generator to shuffle with. drop: fn(reader, history)."""
    out = []
    for c in range(0, len(users), 1000):
        us = users[c : c + 1000]
        rows, cols, w = [], [], []
        for q, x in enumerate(us):
            h = d.history(x)
            if drop is not None:
                h = drop(x, h)
            if order is not None:
                h = order.permutation(h)
            if keep:
                h = h[-keep:]
            age = np.arange(len(h))[::-1]
            rows.append(np.full(len(h), q)); cols.append(h)
            w.append(np.ones(len(h)) if half is None else 0.5 ** (age / half))
        x = sp.csr_matrix((np.concatenate(w).astype(np.float32), (np.concatenate(rows), np.concatenate(cols))), shape=(len(us), BOOKS))
        out.append(ranks(x @ similar, d, us))
    return np.concatenate(out)


def spread(a, b=None, draws=2000):
    """95% interval of a share, or of the difference of two shares of the same readers."""
    x = a.astype(float) if b is None else a.astype(float) - b.astype(float)
    s = x.std() / np.sqrt(len(x))
    return [round(float(x.mean() - 1.96 * s), 4), round(float(x.mean() + 1.96 * s), 4)]


def hit(r, k=10):
    return round(float((r <= k).mean()), 4)


def main(name):
    d = Data()
    test, tune = d.split()
    title, author, series = titles()
    s = similarity(name, d)
    out = {"name": name, "readers": len(test)}
    out["tune"] = {str(h): hit(run(d, tune, s, h)) for h in HALF}
    best = max(HALF, key=lambda h: out["tune"][str(h)])
    out["chosen"] = best
    R = {h: run(d, test, s, h) for h in HALF}
    out["test"] = {str(h): {"hit10": hit(r), "hit50": hit(r, 50), "interval": spread(r <= 10)} for h, r in R.items()}
    out["gain"] = spread(R[best] <= 10, R[None] <= 10)
    print(name, json.dumps(out), flush=True)
    out["shuffled"] = {str(h): [hit(run(d, test, s, h, order=np.random.default_rng(k))) for k in range(3 if h else 1)] for h in HALF}
    keeps = [1, 2, 3, 5, 10, 20, 40, None]
    K = {k: run(d, test, s, keep=k) for k in keeps}
    out["keep_last"] = {str(k): hit(r) for k, r in K.items()}
    out["last10_better_than_all"] = [round(float(x), 4) for x in ((K[10] < K[None]).mean(), (K[10] == K[None]).mean(), (K[10] > K[None]).mean())]
    # what the next book shares with the ones just before it
    h = d.held[test]
    hist = [d.history(x) for x in test]
    same_author = np.array([author[a[-1]] == author[b] for a, b in zip(hist, h)])
    same_series = np.array([series[b] is not None and any(series[j] == series[b] for j in a[-3:]) for a, b in zip(hist, h)])
    near = same_author | same_series
    out["near"] = {"author": round(float(same_author.mean()), 4), "series": round(float(same_series.mean()), 4), "either": round(float(near.mean()), 4)}
    ever = np.array([(author[a] == author[b]).any() or (series[b] is not None and (series[a] == series[b]).any()) for a, b in zip(hist, h)])
    out["ever"] = round(float(ever.mean()), 4)
    shuf = run(d, test, s, best, order=np.random.default_rng(0))
    for g, m in (("near", near), ("other", ~near), ("never", ~ever)):
        out["split_" + g] = {"readers": int(m.sum()), "flat": hit(R[None][m]), "fade": hit(R[best][m]), "fade_shuffled": hit(shuf[m]),
                             "flat_interval": spread(R[None][m] <= 10), "fade_interval": spread(R[best][m] <= 10),
                             "tune_curve": {str(q): hit(R[q][m]) for q in HALF}}
    gain = (R[best] <= 10).astype(int) - (R[None] <= 10).astype(int)
    out["share_of_gain_near"] = round(float(gain[near].sum() / gain.sum()), 4)
    # disliked books rated after the held-out one are left out of the ranking too; how many?
    u, i, r = d.ratings
    after = np.bincount(u[(np.arange(len(u)) > d.held_row[u]) & (d.held_row[u] >= 0)], minlength=d.readers)
    out["later"] = round(float(after[test].mean()), 3)
    lens = np.array([len(a) for a in hist])
    out["history"] = {"mean": round(float(lens.mean()), 1), "quartiles": np.percentile(lens, [5, 25, 50, 75, 95]).tolist()}
    pop = np.asarray(d.likes.sum(0)).ravel()
    out["popular"] = hit(np.concatenate([ranks(np.tile(pop, (len(q), 1)), d, q) for q in np.array_split(test, 10)]))
    (HERE / f"results-{name}.json").write_text(json.dumps(out, indent=1) + "\n")
    np.savez_compressed(f"/tmp/seqrec-{name}.npz", test=test, flat=R[None], best=R[best], near=near)
    print(json.dumps(out), flush=True)


if __name__ == "__main__":
    for n in sys.argv[1:] or ["cosine", "walks", "ease"]:
        main(n)
