"""Writes move-costs.json: what the note says about the cost of moving keys.

    sh fetch_trace.sh
    python3 move_costs.py

Counts on recorded requests, no timing: the output depends on the trace and
on MD5.

cold    The first half of the trace fills four servers that never evict. Then
        a fifth joins and `hash mod 4` becomes `hash mod 5`. A request misses
        when its key hasn't been asked for before on the server it now goes
        to. Misses in the first seconds of the trace's own clock, with the
        change and without it.
mended  2,048 shards on 32 servers, with the hottest key of the first half
        copied to every server. All three tables are made from the first
        half's requests and scored on the second half's: `dealt` in turn,
        `mended` from that by moving one shard at a time from the busiest
        server to the idlest until no move helps, and `fresh`, filled
        heaviest shard first. work = all requests over the busiest server's.
"""

import json
import os

import numpy as np

import shard_exp as s

HERE = os.path.dirname(os.path.abspath(__file__))
SERVERS, SHARDS = 32, 2048


def cold(keys, pos):
    with open(s.TRACE) as f:
        next(f)
        rows = [line.split(",", 2)[:2] for line in f]
    half = len(rows) // 2
    start = float(rows[half][0])
    home = dict(zip(keys, zip((pos % np.uint64(4)).tolist(), (pos % np.uint64(5)).tolist())))
    held = {(home[k.strip()][0], k.strip()) for _, k in rows[:half]}
    out = {}
    for name, which in (("four stay", 0), ("fifth joins", 1)):
        cache = set(held)
        seen = {1: [0, 0], 10: [0, 0], 60: [0, 0]}
        for at, key in rows[half:]:
            key = key.strip()
            place = (home[key][which], key)
            miss = place not in cache
            cache.add(place)
            for limit, tally in seen.items():
                if float(at) - start < limit:
                    tally[0] += 1
                    tally[1] += miss
        out[name] = {str(k): {"requests": n, "misses": m} for k, (n, m) in seen.items()}
    return out


def mended(first, second, pos):
    slot = s.table_slot(pos, SHARDS)
    hot = int(np.argmax(first))
    a, b = first.astype(float), second.astype(float)
    a[hot] = b[hot] = 0
    plan = np.bincount(slot, weights=a, minlength=SHARDS)
    test = np.bincount(slot, weights=b, minlength=SHARDS)
    held = np.bincount(slot, minlength=SHARDS)
    dealt = s.round_robin(SHARDS, SERVERS)
    tables = {"dealt": dealt, "mended": s.targeted_rebalance(dealt, plan, SERVERS, 1.0)[0], "fresh": s.lpt(plan, SERVERS)}
    out = {}
    for name, table in tables.items():
        load = np.bincount(table, weights=test, minlength=SERVERS) + second[hot] / SERVERS
        moved = table != dealt
        out[name] = {"shards_moved": int(moved.sum()), "keys_moved": float(held[moved].sum() / held.sum()),
                     "work": round(float(load.sum() / load.max()), 3)}
    return out


if __name__ == "__main__":
    keys, first, second, pos, _ = s.load_trace()
    out = {"cold": cold(keys, pos), "mended": mended(first, second, pos)}
    with open(os.path.join(HERE, "move-costs.json"), "w") as fh:
        json.dump(out, fh, indent=1)
    print(json.dumps(out, indent=1))
