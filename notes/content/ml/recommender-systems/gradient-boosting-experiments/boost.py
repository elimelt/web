"""Gradient boosted trees for clicks and other yes/no labels, in plain Python."""
from bisect import bisect_left
from math import exp, log


def sigmoid(s):
    return 1 / (1 + exp(-s))


def score(G, H, lam):
    return G * G / (H + lam)


def best_split(hist, G, H, lam, min_h):
    """Scan one feature's bins; hist[b] = (sum of g, sum of h). Returns (gain, last bin on the left)."""
    best = (0.0, None)
    GL = HL = 0.0
    for b, (g, h) in enumerate(hist):
        GL += g
        HL += h
        if HL < min_h or H - HL < min_h:
            continue
        gain = (score(GL, HL, lam) + score(G - GL, H - HL, lam) - score(G, H, lam)) / 2
        if gain > best[0]:
            best = (gain, b)
    return best


class Column(list):
    """The bin of every row for one feature, and the number of bins."""
    bins = 0


def goes_left(test, b):
    return b <= test if isinstance(test, int) else b in test


def boost(cols, y, trees, rate, leaves, lam=0.0, min_h=5.0, find=best_split):
    """cols is a list of Columns. Yields (tree, scores) after each tree."""
    p0 = sum(y) / len(y)
    F = [log(p0 / (1 - p0))] * len(y)
    for _ in range(trees):
        p = [sigmoid(s) for s in F]
        g = [pi - yi for pi, yi in zip(p, y)]
        h = [pi * (1 - pi) for pi in p]
        tree, rows_of = grow(cols, g, h, leaves, lam, min_h, find)
        for rows, value in rows_of:
            for i in rows:
                F[i] += rate * value
        yield tree, F


def histograms(cols, rows, g, h):
    gs = [g[i] for i in rows]
    hs = [h[i] for i in rows]
    out = []
    for col in cols:
        hg, hh = [0.0] * col.bins, [0.0] * col.bins
        for b, x, z in zip([col[i] for i in rows], gs, hs):
            hg[b] += x
            hh[b] += z
        out.append(list(zip(hg, hh)))
    return out


def minus(a, b):
    return [[(x[0] - z[0], x[1] - z[1]) for x, z in zip(p, q)] for p, q in zip(a, b)]


def grow(cols, g, h, leaves, lam, min_h, find):
    """Leaf-wise: always split the leaf with the largest gain, as LightGBM does."""
    def leaf(rows, hist, node):
        G, H = sum(x for x, _ in hist[0]), sum(z for _, z in hist[0])
        (gain, test), f = max(((find(hist[f], G, H, lam, min_h), f) for f in range(len(cols))),
                           key=lambda t: t[0][0])
        node["value"] = -G / (H + lam)
        return dict(rows=rows, hist=hist, node=node, gain=gain, f=f, test=test)

    root = {}
    rows = range(len(g))
    open_leaves = [leaf(rows, histograms(cols, rows, g, h), root)]
    while len(open_leaves) < leaves:
        k = max(range(len(open_leaves)), key=lambda j: open_leaves[j]["gain"])
        L = open_leaves[k]
        if L["test"] is None:
            break
        col, test = cols[L["f"]], L["test"]
        goes = [goes_left(test, b) for b in range(col.bins)]
        left = [i for i in L["rows"] if goes[col[i]]]
        right = [i for i in L["rows"] if not goes[col[i]]]
        # Count only the smaller child; the other is the parent minus it.
        if len(left) < len(right):
            hl = histograms(cols, left, g, h)
            hr = minus(L["hist"], hl)
        else:
            hr = histograms(cols, right, g, h)
            hl = minus(L["hist"], hr)
        node = L["node"]
        node.update(f=L["f"], test=test, left={}, right={})
        open_leaves[k] = leaf(left, hl, node["left"])
        open_leaves.append(leaf(right, hr, node["right"]))
    return root, [(L["rows"], L["node"]["value"]) for L in open_leaves]


def predict(tree, cols, i):
    while "f" in tree:
        tree = tree["left" if goes_left(tree["test"], cols[tree["f"]][i]) else "right"]
    return tree["value"]


def cuts(values, bins):
    """Upper edges of at most `bins` bins of about equal count (equal values stay together)."""
    distinct = sorted(set(values))
    if len(distinct) <= bins:
        return distinct
    v = sorted(values)
    return sorted({v[min(len(v) - 1, (k + 1) * len(v) // bins - 1)] for k in range(bins)} | {v[-1]})


def to_bins(values, edges):
    col = Column(min(bisect_left(edges, v), len(edges) - 1) for v in values)
    col.bins = len(edges)
    return col


def log_loss(F, y):
    return sum(log(1 + exp(-s if t else s)) for s, t in zip(F, y)) / len(y)


def auc(F, y):
    order = sorted(range(len(y)), key=F.__getitem__)
    pos = sum(y)
    ranks = 0.0
    k = 0
    while k < len(order):
        e = k
        while e < len(order) and F[order[e]] == F[order[k]]:
            e += 1
        ranks += sum(y[i] for i in order[k:e]) * (k + e + 1) / 2
        k = e
    return (ranks - pos * (pos + 1) / 2) / (pos * (len(y) - pos))
