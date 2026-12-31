"""The same prediction from reader and book ids, and from statistics about them.
python3 ids.py <goodbooks folder>"""
import json
import random
import sys
from math import log
from multiprocessing import Pool

import boost
import data


def logistic_on_ids(rows, y, sets, l2, rate=0.05, epochs=25):
    """One weight per reader and one per book, by stochastic gradient descent."""
    rng = random.Random(0)
    bias = log(sum(y) / (len(y) - sum(y)))
    wu, wb = {}, {}
    best = (9,)
    order = list(range(len(rows)))
    for epoch in range(epochs):
        rng.shuffle(order)
        step = rate / (1 + epoch)
        for i in order:
            u, b, _ = rows[i]
            a, c = wu.get(u, 0.0), wb.get(b, 0.0)
            e = boost.sigmoid(bias + a + c) - y[i]
            wu[u] = a - step * (e + l2 * a)
            wb[b] = c - step * (e + l2 * c)
        res = [[bias + wu.get(u, 0.0) + wb.get(b, 0.0) for u, b, _ in r] for r, _ in sets]
        losses = [boost.log_loss(s, t) for s, (_, t) in zip(res, sets)]
        if losses[0] < best[0]:
            best = (losses[0], epoch + 1, losses[1], boost.auc(res[1], sets[1][1]))
    return best


def best_subset(hist, G, H, lam, min_h, smooth=10.0, most=32, group=100):
    """LightGBM's split of a categorical feature (FindBestThresholdCategoricalInner), default settings:
    sort the categories by G/(H + 10), then try the first or the last k of them, k at most 32.
    Row counts are estimated from h, as in LightGBM; here with the average h of a row, 0.2."""
    ids = [b for b, (_, h) in enumerate(hist) if h / 0.2 >= smooth]
    ids.sort(key=lambda b: hist[b][0] / (hist[b][1] + smooth))
    best = (0.0, None)
    for seq in (ids, ids[::-1]):
        GL = HL = in_group = 0.0
        for k, b in enumerate(seq[:min(most, (len(ids) + 1) // 2)]):
            GL += hist[b][0]
            HL += hist[b][1]
            in_group += hist[b][1] / 0.2
            if HL < min_h or in_group < group:
                continue
            if H - HL < min_h:
                break
            in_group = 0.0
            gain = (boost.score(GL, HL, lam) + boost.score(G - GL, H - HL, lam) - boost.score(G, H, 0.0)) / 2
            if gain > best[0]:
                best = (gain, frozenset(seq[:k + 1]))
    return best


def trees(cols, y, sets, most, **how):
    """31 leaves, learning rate 0.1. Stops 40 trees after the best one."""
    S = [[log(sum(y) / (len(y) - sum(y)))] * len(t) for _, t in sets]
    best, path = (9, 0), []
    for k, (tree, _) in enumerate(boost.boost(cols, y, most, .1, 31, **how), 1):
        for s, (V, _) in zip(S, sets):
            for i in range(len(s)):
                s[i] += .1 * boost.predict(tree, V, i)
        loss = boost.log_loss(S[0], sets[0][1])
        if loss < best[0]:
            best = (loss, k, boost.log_loss(S[1], sets[1][1]), boost.auc(S[1], sets[1][1]))
        if k in (10, 30, 100, 300):
            path.append((k, round(boost.log_loss(S[1], sets[1][1]), 5)))
            print("categories" if how else "numbers", path, flush=True)
        if k - best[1] > 40:
            break
    return (*best, path)


def logistic_on_table(X, y, sets, epochs=8, rate=0.02):
    """One weight per statistic. A flag marks "no history", counts are taken as logarithms."""
    def feats(X):
        um, un, bm, bn, yr, am, an = X
        cols = [um, [log(1 + v) for v in un], bm, [log(1 + v) for v in bn], [max(v, 1800) for v in yr],
                [a or m for a, m in zip(am, um)], [log(1 + v) for v in an], [float(v == 0) for v in an],
                [float(v == 0) for v in bn]]
        return cols
    A = feats(X)
    stat = []
    for c in A:
        m = sum(c) / len(c)
        stat.append((m, (sum((v - m) ** 2 for v in c) / len(c)) ** .5 or 1.0))
    z = lambda X: list(zip(*[[(v - m) / s for v in c] for c, (m, s) in zip(feats(X), stat)]))
    R, T = z(X), [z(V) for V, _ in sets]
    w, b = [0.0] * len(stat), log(sum(y) / (len(y) - sum(y)))
    best, order, rng = (9,), list(range(len(y))), random.Random(0)
    for epoch in range(epochs):
        rng.shuffle(order)
        step = rate / (1 + 3 * epoch)
        for i in order:
            x = R[i]
            e = step * (boost.sigmoid(b + sum(p * q for p, q in zip(w, x))) - y[i])
            b -= e
            w = [p - e * q for p, q in zip(w, x)]
        S = [[b + sum(p * q for p, q in zip(w, x)) for x in t] for t in T]
        l = boost.log_loss(S[0], sets[0][1])
        if l < best[0]:
            best = (l, epoch + 1, boost.log_loss(S[1], sets[1][1]), boost.auc(S[1], sets[1][1]))
    return best


def run(job):
    seed, name = job
    d = data.load(sys.argv[1], seed=seed)
    held = [d["pick"], d["test"]]
    if "statistics" in name:
        X, y = d["table"](d["train"])
        sets = [d["table"](r) for r in held]
        if name.startswith("logistic"):
            best = logistic_on_table(X, y, sets)
        else:
            E = [boost.cuts(c, 255) for c in X]
            z = lambda X: [boost.to_bins(c, e) for c, e in zip(X, E)]
            best = trees(z(X), y, [(z(V), t) for V, t in sets], MOST)
        n = len(y)
    else:
        rows = d["hist"] + d["train"]
        lab = lambda r: [int(s >= 4) for _, _, s in r]
        y, n = lab(rows), len(rows)
        if name.startswith("logistic"):
            best = min((logistic_on_ids(rows, y, [(r, lab(r)) for r in held], l2) + (l2,)
                        for l2 in (.003, .01, .03)), key=lambda b: b[0])
        else:
            # Ids in random order: goodbooks numbers its books by popularity.
            rng = random.Random(1)
            maps = []
            for k in (0, 1):
                ids = sorted({r[k] for r in rows} | {r[k] for h in held for r in h})
                rng.shuffle(ids)
                maps.append({v: j for j, v in enumerate(ids)})
            def z(rs):
                cols = [boost.Column(m[r[k]] for r in rs) for k, m in enumerate(maps)]
                for c, m in zip(cols, maps):
                    c.bins = len(m)
                return cols
            cols, sets = z(rows), [(z(r), lab(r)) for r in held]
            if "categories" in name:
                best = trees(cols, y, sets, MOST, lam=10.0, find=best_subset)
            else:
                E = [boost.cuts(c, 255) for c in cols]
                q = lambda X: [boost.to_bins(c, e) for c, e in zip(X, E)]
                best = trees(q(cols), y, [(q(V), t) for V, t in sets], MOST)
    return dict(seed=seed, model=name, rows=n, trees_or_epochs=best[1], pick=round(best[0], 5),
                test=round(best[2], 5), auc=round(best[3], 5), extra=best[4:])


MOST = 300
MODELS = ["logistic on ids", "logistic on statistics", "trees on statistics", "trees on ids as numbers",
          "trees on ids as categories"]

if __name__ == "__main__":
    with Pool(4) as pool:
        out = []
        for r in pool.imap_unordered(run, [(s, m) for m in reversed(MODELS) for s in range(3)], chunksize=1):
            print(r, flush=True)
            out.append(r)
    out.sort(key=lambda r: (MODELS.index(r["model"]), r["seed"]))
    with open("ids.json", "w") as f:
        f.write("[\n" + ",\n".join(json.dumps(r) for r in out) + "\n]\n")
