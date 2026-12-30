"""The two-layer GCN of the graph neural networks note, as printed there.
Run this file to check it against sums written out one neighbour at a time;
with --data (see gcn_cora.py) it is also checked on Cora against gcn_cora.py."""

import numpy as np


def weights(links):
    # links[i, j] is 1 if i and j are linked, else 0
    a = links + np.eye(len(links))
    d = a.sum(axis=1)
    return a / np.sqrt(np.outer(d, d))


def scores(links, words, w0, w1):
    a = weights(links)
    h = np.maximum(0, a @ words @ w0)
    return a @ h @ w1


def by_hand(links, words, w0, w1):
    n = len(links)
    near = [[i] + [j for j in range(n) if links[i, j]] for i in range(n)]

    def layer(rows, w):
        return [sum(rows[j] @ w / (len(near[i]) * len(near[j])) ** 0.5 for j in near[i]) for i in range(n)]

    first = [np.maximum(0, r) for r in layer(words, w0)]
    return np.array(layer(first, w1))


if __name__ == "__main__":
    import sys
    from pathlib import Path

    rng = np.random.default_rng(0)
    for n in (1, 2, 5, 30):
        up = np.triu(rng.random((n, n)) < 0.3, 1)
        links = (up | up.T).astype(float)
        words, w0, w1 = rng.normal(size=(n, 6)), rng.normal(size=(6, 4)), rng.normal(size=(4, 3))
        assert np.allclose(scores(links, words, w0, w1), by_hand(links, words, w0, w1), atol=1e-12)
    print("matches the sums written out")
    if "--data" in sys.argv:
        import gcn_cora as g

        d = g.load_cora(Path(sys.argv[sys.argv.index("--data") + 1]))
        m = g.GCN([d["x"].shape[1], 16, 7], 0, g.normalized(d["adj"]))
        z = scores(d["adj"].toarray(), d["x"].toarray(), *m.W)
        assert np.allclose(z, m.forward(d["x"])[0], atol=1e-12)
        print("matches gcn_cora.py on Cora")
