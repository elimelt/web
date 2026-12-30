"""What a fade should be compared with: a rule, and counts of what follows what.

    python3 baselines.py          writes results-baselines.json
                                  (after neighbours.py and attention.py)

rule       the unread books of the last three books' series, the next number
           first, then the last author's other books, best known first
followers  how often book j was liked within ten books after book i, each step
           further counting 0.8 as much, over fans(i)^a * fans(j)^b with a and b
           chosen on the tuning readers
per_top    every method with its half-life chosen on the tuning readers, once
           for hits in the top ten and once for the top fifty
leads      differences between methods on the same 10,000 readers, with 95%
           intervals; the networks are the mean of their two runs
penalty    EASE's ridge penalty, on the tuning readers only
"""
import json
import re
from pathlib import Path

import numpy as np
import scipy.linalg
import scipy.sparse as sp

from data import BOOKS, Data, titles
from measure import hit, run, similarity, spread

HALF = [None, 50, 20, 10, 5, 3, 2, 1, 0.5]
d = Data()
test, tune = d.split()
out = {}
found_by = {}


def followers(window=10, step=0.8):
    n = np.diff(d.start) - 1
    who = np.repeat(np.arange(d.readers), np.maximum(n, 0))
    h = np.concatenate([d.history(x) for x in range(d.readers) if n[x] > 0])
    c = np.zeros((BOOKS, BOOKS), np.float32)
    for g in range(1, window + 1):
        same = who[g:] == who[:-g]
        a, b = h[:-g][same], h[g:][same]
        c += step ** (g - 1) * sp.csr_matrix((np.ones(len(a), np.float32), (a, b)), shape=c.shape).toarray()
    return c


def by_fans(c, a, b):
    n = np.maximum(np.asarray(d.likes.sum(0)).ravel(), 1).astype(np.float32)
    return c / (n[:, None] ** np.float32(a) * n[None] ** np.float32(b))


def per_top(s, name):
    t = {h: run(d, tune, s, h) for h in HALF}
    r = {}
    for top in (10, 50):
        best = max(HALF, key=lambda h: (t[h] <= top).mean())
        x = found_by[name, top] = run(d, test, s, best)
        r[f"top{top}"] = {"half": best, "tune": hit(t[best], top), "test": hit(x, top), "interval": spread(x <= top)}
    r["flat"] = [hit(run(d, test, s), k) for k in (10, 50)]
    return r


# the rule, on the readers who go on with an author or a series
title, author, series = titles()
series = [s if isinstance(s, str) else None for s in series]
number = np.array([float((re.search(r"#(\d+\.?\d*)", t) or [0, "nan"])[1]) for t in title])
fans = np.asarray(d.likes.sum(0)).ravel()
in_series, by_author = {}, {}
for j in range(BOOKS):
    if series[j]:
        in_series.setdefault(series[j], []).append(j)
    by_author.setdefault(author[j], []).append(j)


def rule(x, k=10):
    h = d.history(x)
    seen = set(d.rated[x].indices.tolist())
    names = []
    for b in h[-3:][::-1]:
        more = [j for j in in_series.get(series[b], []) if j not in seen and j not in names] if series[b] else []
        n = number[b]
        # numbers after this one going up, then the earlier ones
        names += sorted(more, key=lambda j: (not number[j] > n, number[j] if number[j] > n else -np.nan_to_num(number[j]), j))
    names += sorted((j for j in by_author[author[h[-1]]] if j not in seen and j not in names), key=lambda j: -fans[j])
    return names[:k]


held = d.held[test]
found_by["rule", 10] = np.array([1 if held[q] in rule(x) else BOOKS for q, x in enumerate(test)])
found_by["rule", 50] = np.array([1 if held[q] in rule(x, 50) else BOOKS for q, x in enumerate(test)])
found = found_by["rule", 10] <= 10
kind = []
for q, x in enumerate(test):
    h, b = d.history(x), held[q]
    s = [j for j in h[-3:][::-1] if series[b] and series[j] == series[b]]
    if s:
        gap = number[b] - number[s[0]]
        kind.append("next" if gap == 1 else "earlier" if gap < 0 else "later or unnumbered")
    else:
        kind.append("author only" if author[h[-1]] == author[b] else "")
kind = np.array(kind)
near = kind != ""
out["kinds"] = {k: int((kind == k).sum()) for k in np.unique(kind)}
# the cosine's settings and ranks come from neighbours.py
kept = np.load("/tmp/seqrec-near-cosine.npz")
assert (kept["test"] == test).all()
for t in (10, 50):
    found_by["cosine", t] = kept[f"fade{t}"]
fade = found_by["cosine", 10] <= 10
out["rule"] = {"near": round(float(found[near].mean()), 4), "all": hit(found_by["rule", 10]), "interval": spread(found), "top50": hit(found_by["rule", 50]),
               "fade_near": round(float(fade[near].mean()), 4), "fade_and_not_rule_all": int((fade & ~found).sum())}
print(json.dumps(out), flush=True)

c = followers()
# how much to discount well-known books, chosen on the tuning readers
powers = [(a, b) for a in (0, 0.25, 0.5, 1) for b in (0.25, 0.5)]
tried = {p: hit(run(d, tune, by_fans(c, *p), 1)) for p in powers}
chosen = max(tried, key=tried.get)
out["followers_powers"] = {str(p): v for p, v in tried.items()}
print(tried, flush=True)
f = by_fans(c, *chosen)
del c
out["followers"] = per_top(f, "followers")
print(json.dumps(out["followers"]), flush=True)
s = similarity("ease", d)
out["ease"] = per_top(s, "ease")
print(json.dumps(out["ease"]), flush=True)
del s, f
for t in (10, 50):
    for net in ("attention", "age"):
        found_by[net, t] = [np.load(f"/tmp/seqrec-{net}-{seed}.npz")["ranks"] for seed in (0, 1)]
top = lambda name, t: np.mean([r <= t for r in np.atleast_2d(found_by[name, t])], axis=0)
pairs = [("ease", "attention"), ("ease", "age"), ("ease", "cosine"), ("ease", "followers"), ("followers", "cosine"), ("attention", "followers")]
out["leads"] = {f"{a} - {b}": {f"top{t}": [round(float((top(a, t) - top(b, t)).mean()), 4), spread(top(a, t), top(b, t))] for t in (10, 50)} for a, b in pairs}
print(json.dumps(out["leads"]), flush=True)
(Path(__file__).with_name("results-baselines.json")).write_text(json.dumps(out, indent=1) + "\n")

g = (d.likes.T @ d.likes).toarray().astype(np.float32)
out["penalty"] = {}
for ridge in (100, 400, 1000):
    p = g.copy()
    p[np.diag_indices(BOOKS)] += ridge
    p = scipy.linalg.inv(p, overwrite_a=True)
    p /= -np.diag(p).copy()
    np.fill_diagonal(p, 0)
    out["penalty"][str(ridge)] = {"flat": hit(run(d, tune, p)), "half 3": hit(run(d, tune, p, 3)), "half 10, top 50": hit(run(d, tune, p, 10), 50)}
    print(ridge, out["penalty"][str(ridge)], flush=True)
(Path(__file__).with_name("results-baselines.json")).write_text(json.dumps(out, indent=1) + "\n")
