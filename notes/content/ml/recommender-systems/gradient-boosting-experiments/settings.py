"""Learning rate, leaves and bins, one changed at a time. python3 settings.py <goodbooks folder>"""
import json
import sys
from math import log
from multiprocessing import Pool

import boost
import data

RUNS = [(r, 31, 255) for r in (1, .3, .1, .03)] + [(.1, n, 255) for n in (2, 4, 8, 127)] + \
       [(.1, 31, b) for b in (7, 15, 63, 100_000)]


def run(job):
    seed, rate, leaves, bins = job
    d = data.load(sys.argv[1], seed=seed)
    X, y = d["table"](d["train"][:50_000])
    parts = {k: d["table"](d[k][:50_000]) for k in ("pick", "test")}
    edges = [boost.cuts(c, bins) for c in X]
    cols = [boost.to_bins(c, e) for c, e in zip(X, edges)]
    held = {k: ([boost.to_bins(c, e) for c, e in zip(V, edges)], yv) for k, (V, yv) in parts.items()}
    start = log(sum(y) / (len(y) - sum(y)))
    S = {k: [start] * len(yv) for k, (_, yv) in held.items()}
    best, k = (9, 0, 0, 0), 0
    for k, (tree, F) in enumerate(boost.boost(cols, y, 3000, rate, leaves), 1):
        for part, (V, _) in held.items():
            s = S[part]
            for i in range(len(s)):
                s[i] += rate * boost.predict(tree, V, i)
        loss = boost.log_loss(S["pick"], held["pick"][1])
        if loss < best[0]:
            best = (loss, k, boost.log_loss(S["test"], held["test"][1]), boost.log_loss(F, y),
                    boost.auc(S["test"], held["test"][1]))
        if k - best[1] > max(20, 4 / rate):
            break
    return dict(seed=seed, rate=rate, leaves=leaves, bins=bins, trees=best[1], test=round(best[2], 5),
                train=round(best[3], 5), auc=round(best[4], 5), most_bins=max(map(len, edges)))


if __name__ == "__main__":
    jobs = [(s, *r) for s in range(3) for r in RUNS]
    with Pool(4) as pool:
        out = []
        for r in pool.imap_unordered(run, jobs, chunksize=1):
            print(r, flush=True)
            out.append(r)
    out.sort(key=lambda r: (RUNS.index((r["rate"], r["leaves"], r["bins"])), r["seed"]))
    with open("settings.json", "w") as f:
        f.write("[\n" + ",\n".join(json.dumps(r) for r in out) + "\n]\n")
