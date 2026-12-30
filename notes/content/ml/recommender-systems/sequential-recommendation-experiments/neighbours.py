"""How many books each book may vote for, chosen with the half-life on the tuning readers.

    python3 neighbours.py [cosine|walks ...]     writes results-neighbours-<name>.json

grid      the tuning readers' hit rates for every pair of settings
top10     the best settings without a fade ("alike") and with one ("fade"),
top50     on the 10,000 test readers
curve     for each half-life its best number of neighbours, on the test readers,
          and the same in shuffled histories
split     who gains: readers who go on with an author or a series, and others
"""
import json
import sys
from pathlib import Path

import numpy as np
import scipy.sparse as sp

from data import Data, titles, votes
from measure import HALF, hit, run, spread

NEAR = [1, 2, 3, 5, 10, 20, 50, 100, 200, 500, 1000]


def cut(s, k):
    """Each row's k largest, ties kept, as nearest() does."""
    rows = [s.data[a:b] for a, b in zip(s.indptr, s.indptr[1:])]
    least = np.array([np.partition(r, -k)[-k] if len(r) > k else 0 for r in rows])
    keep = s.data >= np.repeat(least, np.diff(s.indptr))
    t = sp.csr_matrix((s.data * keep, s.indices, s.indptr), shape=s.shape, copy=True)
    t.eliminate_zeros()
    return t


def table(name, d):
    if name == "cosine":
        return votes(d.likes, np.ones(d.readers, np.float32), k=max(NEAR))
    # walks of three steps are the cosine with two more divisions
    read = np.maximum(np.asarray(d.likes.sum(1)).ravel(), 1)
    fans = np.maximum(np.asarray(d.likes.sum(0)).ravel(), 1)
    w = votes(d.likes, (1 / read).astype(np.float32), k=max(NEAR))
    return (sp.diags((1 / np.sqrt(fans)).astype(np.float32)) @ w).tocsr()


def groups(d, test):
    title, author, series = titles()
    near, ever = [], []
    for x in test:
        h, b = d.history(x), d.held[x]
        same = lambda js: series[b] is not None and (series[js] == series[b]).any()
        near.append(author[h[-1]] == author[b] or same(h[-3:]))
        ever.append((author[h] == author[b]).any() or same(h))
    near, ever = np.array(near), np.array(ever)
    return {"near": near, "other": ~near, "never": ~ever}


def main(name):
    d = Data()
    test, tune = d.split()
    s = table(name, d)
    S = {k: cut(s, k) for k in NEAR}
    del s
    T = {(k, h): run(d, tune, S[k], h) for k in NEAR for h in HALF}
    share = lambda p, t=10: float((T[p] <= t).mean())
    out = {"halves": HALF, "grid": {f"top{t}": {str(k): [hit(T[k, h], t) for h in HALF] for k in NEAR} for t in (10, 50)}}
    keep = {}
    for t in (10, 50):
        out[f"top{t}"] = {}
        for what, halves in (("alike", [None]), ("fade", HALF)):
            k, h = max(((k, h) for k in NEAR for h in halves), key=lambda p: share(p, t))
            r = keep[f"{what}{t}"] = run(d, test, S[k], h)
            out[f"top{t}"][what] = {"near": k, "half": h, "tune": hit(T[k, h], t), "test": hit(r, t), "interval": spread(r <= t)}
    print(name, json.dumps(out), flush=True)
    out["curve"] = {}
    for h in HALF:
        k = max(NEAR, key=lambda k: share((k, h)))
        mixed = [hit(run(d, test, S[k], h, order=np.random.default_rng(q))) for q in range(3 if h else 1)]
        out["curve"][str(h)] = {"near": k, "test": hit(run(d, test, S[k], h)), "shuffled": mixed}
    alike, fade = keep["alike10"] <= 10, keep["fade10"] <= 10
    out["gains_and_loses"] = [int((fade & ~alike).sum()), int((alike & ~fade).sum())]
    out["split"] = {}
    for g, m in groups(d, test).items():
        out["split"][g] = {"readers": int(m.sum()), "alike": hit(~alike[m], 0), "fade": hit(~fade[m], 0), "alike_interval": spread(alike[m]), "fade_interval": spread(fade[m]),
                           "share_of_gain": round(float((fade[m].sum() - alike[m].sum()) / (fade.sum() - alike.sum())), 4)}
    np.savez_compressed(f"/tmp/seqrec-near-{name}.npz", test=test, **keep)
    Path(__file__).with_name(f"results-neighbours-{name}.json").write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps({k: v for k, v in out.items() if k != "grid"}), flush=True)


if __name__ == "__main__":
    for n in sys.argv[1:] or ["cosine", "walks"]:
        main(n)
