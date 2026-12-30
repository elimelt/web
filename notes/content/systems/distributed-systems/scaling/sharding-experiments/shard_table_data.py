"""Writes shard-table-data.json for the note's figures and its text.

    sh fetch_trace.sh
    python3 shard_table_data.py

Counts only, no timing: the output depends on the trace and on MD5.

moved[n][m]   keys whose server changes when `hash mod n` becomes
              `hash mod m`, for n and m from 1 to 12, and for 32 to 33
shards        keys and requests in each of 40 shards (hash mod 40)
fewest        fewest shards a fifth, empty server has to take so that no
              server gets more than 1.05 times an even share of requests
useful        for 1 to 64 servers, and with the k hottest keys (of the first
              half) copied to every server: one over the busiest server's
              share of requests. 2,048 shards are placed by the first half of
              the trace, heaviest first, and scored on the second half.
useful_ring   the same score for a ring with 256 points per server, a mean
              over 20 placements, no key copied
"""

import itertools
import json
import os

import numpy as np

import shard_exp as s

HERE = os.path.dirname(os.path.abspath(__file__))
SHARDS, OLD = 40, 4
COPIED = (0, 1, 2, 4, 8, 16)
MOST = 64


def fewest(load, servers=OLD, limit=1.05):
    """Load is in even shares. Tries every set of up to 6 shards."""
    totals = [load[i::servers].sum() for i in range(servers)]
    for size in range(7):
        best = None
        for c in itertools.combinations(range(len(load)), size):
            left = list(totals)
            for e in c:
                left[e % servers] -= load[e]
            got = sum(totals) - sum(left)
            top = max(max(left), got)
            if top <= limit and (best is None or top < best[1]):
                best = (c, top)
        if best:
            return {"size": size, "shards": list(best[0]), "busiest": best[1]}


def main():
    keys, first, second, pos, total = s.load_trace()
    req = first + second
    out = {"keys": len(keys), "requests": total}

    owner = [None] + [pos % np.uint64(n) for n in range(1, 13)]
    out["moved"] = [[int((owner[n] != owner[m]).sum()) for m in range(1, 13)] for n in range(1, 13)]
    out["moved_32_33"] = int((pos % np.uint64(32) != pos % np.uint64(33)).sum())

    shard = (pos % np.uint64(SHARDS)).astype(int)
    k = np.bincount(shard, minlength=SHARDS)
    r = np.bincount(shard, weights=req, minlength=SHARDS)
    out["shards"] = [[int(a), int(b)] for a, b in zip(k, r)]
    f = fewest(r / total * (OLD + 1))
    f["keys"] = int(k[f["shards"]].sum())
    out["fewest"] = f

    hot = np.argsort(-first, kind="stable")
    out["top"] = [float(x) for x in np.sort(req)[::-1][:20] / total]
    slot = s.table_slot(pos, 2048)
    out["useful"] = {}
    for copied in COPIED:
        w1, w2 = first.astype(float), second.astype(float)
        spread1, spread2 = w1[hot[:copied]].sum(), w2[hot[:copied]].sum()
        w1[hot[:copied]] = 0
        w2[hot[:copied]] = 0
        e1 = np.bincount(slot, weights=w1, minlength=2048)
        e2 = np.bincount(slot, weights=w2, minlength=2048)
        row = []
        for n in range(1, MOST + 1):
            own = s.lpt(e1, n)
            load = np.bincount(own, weights=e2, minlength=n) + spread2 / n
            row.append(round(float(load.sum() / load.max()), 3))
        out["useful"][copied] = row
    ring = []
    for n in range(1, MOST + 1):
        v = []
        for seed in range(s.SEEDS):
            toks, own = s.ring(n, 256, seed)
            load = np.bincount(s.lookup(toks, own, pos), weights=second, minlength=n)
            v.append(load.sum() / load.max())
        ring.append(round(float(np.mean(v)), 3))
    out["useful_ring"] = ring
    with open(os.path.join(HERE, "shard-table-data.json"), "w") as fh:
        json.dump(out, fh, separators=(",", ":"))
    print(json.dumps({k: out[k] for k in ("moved_32_33", "fewest", "top")}))
    print("4->5", out["moved"][3][4], "4->8", out["moved"][3][7])
    for c in COPIED:
        u = out["useful"][c]
        print(c, [(n, u[n - 1]) for n in (4, 8, 12, 16, 17, 18, 20, 24, 32, 48, 64)])
    print("ring", [(n, ring[n - 1]) for n in (4, 8, 16, 17, 32, 64)])


if __name__ == "__main__":
    main()
