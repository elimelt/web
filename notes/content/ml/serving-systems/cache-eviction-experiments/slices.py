"""Slices of the chat trace small enough to play by hand, and what the best player can reach.

  python3 slices.py            # 300 random slices: LRU against the best possible
  python3 slices.py list       # slices that would make a game
  python3 slices.py write N    # slice N becomes the figure's data

A slice is twelve conversations that begin within fifteen minutes, with all
their requests in that time. A conversation is kept or dropped whole. Sizes are
rounded to thousands of tokens.
"""
import json, os, sys
from functools import lru_cache
import numpy as np
from replay import HERE, get

ROOM = 8  # thousand tokens
WINDOW = 900  # seconds
FIGURE = os.path.join(HERE, "../../../../src/figures/ml/serving-systems/cache-eviction/evict-game/data.json")


def play(reqs, choose):
    """reqs: (seconds, conversation, size, turn, kind). choose(cache, k, new) names the one to drop."""
    cache, reused, drops = {}, 0, []
    for k, (_, c, size, _, _) in enumerate(reqs):
        if c in cache:
            reused += min(cache[c][0], size)
        cache[c] = (size, k, cache[c][2] + 1 if c in cache else 1)
        while sum(v[0] for v in cache.values()) > ROOM:
            x = choose(cache, k, c)
            drops.append((k, x))
            del cache[x]
    return reused, drops


LRU = lambda cache, k, new: min((x for x in cache if x != new), key=lambda x: cache[x][1])
MOST_USED = lambda cache, k, new: min((x for x in cache if x != new), key=lambda x: (cache[x][2], cache[x][1]))


def best(reqs):
    """The most tokens any sequence of drops can reuse, and one such sequence. Tries them all."""

    def ways(cache, new):
        if sum(s for _, s in cache) <= ROOM:
            yield (), cache
            return
        for item in cache:
            if item[0] != new:
                for more, left in ways(cache - {item}, new):
                    yield (item[0],) + more, left

    @lru_cache(None)
    def go(k, cache):
        if k == len(reqs):
            return 0, ()
        _, c, size, _, _ = reqs[k]
        held = dict(cache)
        hit = min(held.pop(c), size) if c in held else 0
        now, top = frozenset(held.items()) | {(c, size)}, None
        for dropped, left in ways(now, c):
            v, later = go(k + 1, left)
            if top is None or v > top[0] or (v == top[0] and len(dropped) + len(later) < len(top[1])):
                top = (v, tuple((k, x) for x in dropped) + later)
        return hit + top[0], top[1]

    return go(0, frozenset())


def slices(count):
    tr = get("bailian-chat")
    t, n = tr["t"], len(tr["t"])
    index = {c: i for i, c in enumerate(tr["chat"])}
    root = np.arange(n)
    for i, p in enumerate(tr["parent"]):
        if p >= 0 and p in index:
            root[i] = root[index[p]]
    starts = np.unique(root)
    for seed in range(count):
        rng = np.random.default_rng(seed)
        t0 = rng.uniform(600, 6000)
        pool = starts[(t[starts] >= t0) & (t[starts] < t0 + WINDOW)]
        pick = set(rng.choice(pool, 12, replace=False).tolist())
        rows = [i for i in np.nonzero((t >= t0) & (t < t0 + WINDOW))[0] if int(root[i]) in pick]
        reqs = [(round(float(t[i] - t0)), int(root[i]), max(1, round(tr["inp"][i] / 1000)), int(tr["turn"][i]), tr["types"][tr["type"][i]]) for i in rows]
        if max(r[2] for r in reqs) <= ROOM and len(reqs) <= 30:
            yield seed, reqs


if __name__ == "__main__":
    what = sys.argv[1] if len(sys.argv) > 1 else "all"
    rows = []
    for seed, reqs in slices(300 if what == "all" else 1500 if what == "list" else int(sys.argv[2]) + 1):
        if what == "write" and seed != int(sys.argv[2]):
            continue
        a, drops = play(reqs, LRU)
        b, ideal = best(reqs)
        c, _ = play(reqs, MOST_USED)
        rows.append((a, b, c, sum(r[2] for r in reqs)))
        if what == "list" and 5 <= len(drops) <= 9 and len(reqs) <= 20 and b >= 1.8 * a and b - a >= 5 and max(r[3] for r in reqs) <= 9:
            print(seed, "requests", len(reqs), "drops", len(drops), len(ideal), "lru", a, "best", b, "most used", c, "of", rows[-1][3], [(r[0], "%x" % sorted({q[1] for q in reqs}).index(r[1]), r[2], r[3], r[4]) for r in reqs], flush=True)
        if what == "write":
            order = list(dict.fromkeys(r[1] for r in reqs))
            letter = {c: chr(65 + i) for i, c in enumerate(order)}
            data = dict(seed=seed, room=ROOM, seconds=WINDOW, requests=[[r[0], letter[r[1]], r[2], r[3], r[4]] for r in reqs], lru=a, best=b, ideal=[[k, letter[x]] for k, x in ideal])
            os.makedirs(os.path.dirname(FIGURE), exist_ok=True)
            with open(FIGURE, "w") as f:
                json.dump(data, f, separators=(",", ":"))
            print(data)
    if what == "all":
        r = np.array(rows)
        res = dict(slices=len(r), lru=float(r[:, 0].mean()), best=float(r[:, 1].mean()), most_used=float(r[:, 2].mean()), prompts=float(r[:, 3].mean()), hindsight_better=float((r[:, 1] > r[:, 0]).mean()))
        with open(os.path.join(HERE, "results/slices.json"), "w") as f:
            json.dump(res, f, indent=1)
        print(res)
