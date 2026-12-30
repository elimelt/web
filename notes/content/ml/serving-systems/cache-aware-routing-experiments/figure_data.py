"""Records what the note's three figures draw. Run after changing replay.py."""
import json
import os

import numpy as np

from replay import HERE, HOME, PRICE, RULES, TURNS, faster, load_of, pooled, run, trace

FIGURES = os.path.join(HERE, "../../../../src/figures/ml/serving-systems/cache-aware-routing")
tr = trace("mooncake-conversation")
big = pooled(tr)


def save(folder, data):
    os.makedirs(os.path.join(FIGURES, folder), exist_ok=True)
    with open(os.path.join(FIGURES, folder, "data.json"), "w") as f:
        json.dump(data, f, separators=(",", ":"))
        f.write("\n")


# 1. The hour under five rules, and one conversation of ten messages in it: picked
# because it grows from 3 blocks to 16, so that it passes the cut at 8.
talk = [i for i in range(len(tr["inp"])) if tr["start"][i + 1] - tr["start"][i] >= 2
        and tr["blocks"][tr["start"][i] + 1] == tr["blocks"][tr["start"][6281] + 1]]
hour = {"longest": dict(price=0.0), "turns": dict(rule=TURNS), "home2": dict(rule=HOME, depth=2), "home8": dict(rule=HOME, depth=8), "home32": dict(rule=HOME, depth=32)}
rows = {}
for name, rule in hour.items():
    r = run(tr, **rule)
    rows[name] = dict(kept=r["kept"], reuse=round(r["reuse"], 4), cache=r["cache"].tolist(), hours=[round(x / 5000 / 3600, 3) for x in r["work"]],
                      talk=[[int(r["where"][i]), int(r["hit"][i])] for i in talk])
save("route-hour", dict(pooled=dict(kept=big["kept"], reuse=round(big["reuse"], 4)), sizes=[int(tr["inp"][i]) for i in talk],
                        minutes=[round(float(tr["t"][i] - tr["t"][talk[0]]) / 60, 1) for i in talk], rules=rows))

# 2. Seconds of reading queued at each server, the highest in every 15 s.
STEP = 15


def queues(r):
    edge = np.arange(0, 3540, STEP)
    top = np.zeros((8, len(edge)))
    for s in range(8):
        mine = r["where"] == s
        t, free = tr["t"][mine], (tr["t"] + r["wait"])[mine]
        before = np.searchsorted(t, edge) - 1
        top[s] = np.where(before >= 0, np.maximum(0, free[np.maximum(before, 0)] - edge), 0)
        np.maximum.at(top[s], np.minimum(t // STEP, len(edge) - 1).astype(int), free - t)
    return np.round(top).astype(int).tolist()


both = {}
for name, rule in (("home", "home after 2 blocks"), ("queue", "shortest queue")):
    r = run(tr, **RULES[rule])
    both[name] = dict(reuse=round(r["reuse"], 4), mean=round(r["mean"], 2), queues=queues(r))
save("route-queues", dict(step=STEP, **both))

# 3. Mean wait when the same hour is played slower or faster.
LOADS = [round(0.4 + 0.1 * i, 1) for i in range(13)]
PRICES = [0.01, 0.03, 0.1, 0.3, 1.0, 3.0, 10.0, 30.0, None]
curve = lambda **rule: [round(run(faster(tr, x / load_of(tr)), **rule)["mean"], 2) for x in LOADS]
priced = []
for p in PRICES:
    rule = dict(rule=PRICE, price=np.inf if p is None else p)
    r = run(tr, **rule)
    priced.append(dict(price=p, reuse=round(r["reuse"], 4), mean=round(r["mean"], 2), waits=curve(**rule)))
save("route-price", dict(loads=LOADS, load=round(load_of(tr), 3), turns=curve(rule=TURNS), home=curve(rule=HOME, depth=2), prices=priced))
