"""Walks of three steps on the reader-book graph, with nothing trained.

    python3 walks.py          writes results-three-steps.json

A step multiplies by 1/sqrt(degree * degree), so the walks from a reader to an
unread book sum to 9/2 of the score of a two-layer LightGCN whose first layer
is one-hot. Written out, each liked book i votes for j with

    1/fans(i) * 1/sqrt(fans(j)) * sum over shared readers of 1/read(reader),

which is `alike` with trust 1/read and an extra 1/sqrt(fans(i)).
"""
import json
from pathlib import Path

import numpy as np
import scipy.sparse as sp

from data import BOOKS, Data
from measure import hit, run, spread
from recency import nearest

d = Data()
test, tune = d.split()
read = np.maximum(np.asarray(d.likes.sum(1)).ravel(), 1)
fans = np.maximum(np.asarray(d.likes.sum(0)).ravel(), 1)

w = (d.likes.T @ (sp.diags((1 / read).astype(np.float32)) @ d.likes)).toarray().astype(np.float32)
np.fill_diagonal(w, 0)
w *= (1 / fans)[:, None].astype(np.float32)
w *= (1 / np.sqrt(fans))[None].astype(np.float32)

# against the normalized adjacency matrix itself, for a few readers
b = sp.diags(read ** -0.5) @ d.likes @ sp.diags(fans ** -0.5)
for x in test[:20]:
    walk = np.asarray((b[x] @ b.T @ b).todense()).ravel()
    h = d.history(x)
    mine = w[h].sum(0) / np.sqrt(read[x])
    free = np.setdiff1d(np.arange(BOOKS), h)
    assert np.allclose(walk[free], mine[free], rtol=1e-3)

out = {}
R = {h: run(d, test, w, h) for h in (None, 10, 5, 3, 2, 1, 0.5)}
out["three_steps"] = {str(h): {"hit10": hit(r), "interval": spread(r <= 10)} for h, r in R.items()}
out["tune"] = {str(h): hit(run(d, tune, w, h)) for h in (None, 10, 5, 3, 2, 1, 0.5)}
# which of the walk's divisions helps? each differs from the cosine by one
cos = (d.likes.T @ d.likes).toarray().astype(np.float32)
np.fill_diagonal(cos, 0)
cos /= np.sqrt(np.outer(fans, fans)).astype(np.float32)
out["parts"] = {"cosine, every neighbour": hit(run(d, test, cos))}
out["parts"]["and shared readers divided by their books"] = hit(run(d, test, w * np.sqrt(fans)[:, None].astype(np.float32)))
cos *= (1 / np.sqrt(fans))[:, None].astype(np.float32)
out["parts"]["cosine, own books divided by root of their fans"] = hit(run(d, test, cos))
near = nearest(cos)
out["parts"]["the same, 100 nearest"] = hit(run(d, test, near))
Path(__file__).with_name("results-three-steps.json").write_text(json.dumps(out, indent=1) + "\n")
print(json.dumps(out))
