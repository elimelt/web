"""What b does when a trained model ranks by score + b * log p.

  python dial.py ratings.csv models/ dial.json name [name ...]

For every model of save_models.py and b = 0, 0.05 ... 1.5: the share of evaluation
readers whose held-out book is among the top 50, overall and by the held-out book's
bucket (head, torso, tail), and at every fifth b each bucket's share of the 50 places. "popularity"
is one list for everybody, by training count. Results are added to dial.json.
"""
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import twotower as tt

B = np.round(np.arange(0, 1.501, 0.05), 2)
K = 50


def prepare(data):
    counts = np.bincount(data["train_i"], minlength=data["n_items"]).astype(float)
    users = np.nonzero(data["held"] >= 0)[0]
    order = np.argsort(data["seen_u"], kind="stable")
    su, si = data["seen_u"][order], data["seen_i"][order]
    lo, hi = np.searchsorted(su, users), np.searchsorted(su, users, side="right")
    log_p = np.log(np.maximum(counts, 1) / counts.sum()).astype(np.float32)
    return dict(users=users, si=si, lo=lo, hi=hi, held=data["held"][users], counts=counts,
                log_p=log_p, bucket=tt.buckets(counts))


def sweep(d, U, V, log_p=None, bs=B, every=5):
    """Ranks of the held-out books, readers by b, and places per bucket, b by bucket."""
    lp = d["log_p"] if log_p is None else log_p
    ranks = np.empty((len(d["users"]), len(bs)), np.int32)
    places = np.zeros((len(range(0, len(bs), every)), 3))
    for c in range(0, len(d["users"]), 500):
        us = d["users"][c:c + 500]
        S0 = U[us] @ V.T
        for k in range(len(us)):
            S0[k, d["si"][d["lo"][c + k]:d["hi"][c + k]]] = -np.inf
        rows = np.arange(len(us))
        for j, b in enumerate(bs):
            S = S0 + np.float32(b) * lp
            t = S[rows, d["held"][c:c + 500]]
            ranks[c:c + 500, j] = (S > t[:, None]).sum(1) + 1
            if j % every == 0:
                top = np.argpartition(-S, K, axis=1)[:, :K]
                places[j // every] += np.bincount(d["bucket"][top].ravel(), minlength=3)
    return ranks, places / max(places[0].sum(), 1)


def summarise(d, ranks, places):
    hb = d["bucket"][d["held"]]
    hit = ranks <= K
    return dict(hit=hit.mean(0).round(5).tolist(),
                by_bucket=[hit[hb == j].mean(0).round(5).tolist() for j in range(3)],
                places=places.T.round(5).tolist())


if __name__ == "__main__":
    data = tt.load(sys.argv[1])
    d = prepare(data)
    out = Path(sys.argv[3])
    res = json.loads(out.read_text()) if out.exists() else {"b": B.tolist()}
    c = d["counts"] - 1e-6 * np.arange(len(d["counts"]))
    r, p = sweep(d, np.ones((data["n_users"], 1), np.float32), c.astype(np.float32)[:, None], bs=[0.0])
    res["popularity"] = summarise(d, r, p)
    for name in sys.argv[4:]:
        z = np.load(Path(sys.argv[2]) / f"{name}.npz")
        res[name] = summarise(d, *sweep(d, z["U"], z["V"]))
        h = res[name]["hit"]
        print(name, "b=0", h[0], "b=1", h[20], "best", max(h), "at", B[int(np.argmax(h))], flush=True)
    out.write_text(json.dumps(res))
