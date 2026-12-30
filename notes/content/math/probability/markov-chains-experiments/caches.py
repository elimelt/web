"""Two LRU caches that hear the same requests, and what the figure needs.
Exact: the whole distribution over 'which keys came, most recent first' is moved
one request at a time (109,601 states for 8 keys).
    python3 caches.py > caches.txt      also writes caches.json for the figure
"""
import itertools
import json
from collections import OrderedDict
from pathlib import Path
import random

import numpy as np

N, STEPS = 8, 60
POPULAR = {"alike": np.full(N, 1 / N), "skewed": (1 / np.arange(1, N + 1)) / (1 / np.arange(1, N + 1)).sum()}


def recent(p, steps):
    """The law of the requested keys, most recent first, after 0..steps requests."""
    n = len(p)
    states = [s for j in range(n + 1) for s in itertools.permutations(range(n), j)]
    at = {s: i for i, s in enumerate(states)}
    to = np.array([[at[(k,) + tuple(x for x in s if x != k)] for s in states] for k in range(n)])
    law = np.zeros(len(states))
    law[0] = 1
    out = [law]
    for _ in range(steps):
        new = np.zeros(len(states))
        for k in range(n):
            np.add.at(new, to[k], p[k] * law)
        law = new
        out.append(law)
    return states, out


def front(s, start, room):
    """What an LRU cache holds, newest first, if it began full of `start`."""
    return (s + tuple(x for x in start if x not in s))[:room]


def distances(states, laws, a, b, room):
    """Exact distance between the contents of a cache begun as a and one begun as b."""
    names = {}
    ia = np.array([names.setdefault(front(s, a, room), len(names)) for s in states])
    ib = np.array([names.setdefault(front(s, b, room), len(names)) for s in states])
    return [float(np.abs(np.bincount(ia, law, len(names)) - np.bincount(ib, law, len(names))).sum() / 2) for law in laws]


def settled(p, room):
    """What an LRU cache holds after endless requests: a is newest with p_a, then b with p_b / (1 - p_a), ..."""
    law = {}
    for s in itertools.permutations(range(len(p)), room):
        left, q = 1.0, 1.0
        for k in s:
            q *= p[k] / left
            left -= p[k]
        law[s] = q
    return law


def unsettled(states, laws, start, room, goal):
    """Exact distance between a cache begun as `start` and a settled one."""
    names = {s: i for i, s in enumerate(goal)}
    want = np.array(list(goal.values()))
    at = np.array([names[front(s, start, room)] for s in states])
    return [float(np.abs(np.bincount(at, law, len(want)) - want).sum() / 2) for law in laws]


def when_full(p, room):
    """The law of the contents, newest first, at the request that fills an empty cache."""
    law, full = {(): 1.0}, {}
    while sum(law.values()) > 1e-15:
        new = {}
        for s, w in law.items():
            for k, q in enumerate(p):
                d = (k,) + tuple(x for x in s if x != k)
                into = full if len(d) == room else new
                into[d] = into.get(d, 0) + w * q
        law = new
    return full


def lru(contents, key, room):
    return ([key] + [c for c in contents if c != key])[:room]


if __name__ == "__main__":
    a, b = tuple(range(N)), tuple(reversed(range(N)))
    result = {"n": N, "steps": STEPS}
    for name, p in POPULAR.items():
        states, laws = recent(p, STEPS)
        size = np.array([len(s) for s in states])
        full = {}
        for room in range(1, N):
            apart = [float(law[size < room].sum()) for law in laws]
            true = distances(states, laws, a, b, room)
            assert all(d <= m + 1e-12 for d, m in zip(true, apart))
            goal = settled(p, room)
            left = unsettled(states, laws, a, room, goal)
            other = unsettled(states, laws, b, room, goal)
            assert all(d <= m + 1e-12 for d, m in zip(left + other, apart + apart))
            full[room] = {"apart": [round(x, 4) for x in apart], "distance": [round(x, 4) for x in left], "other": [round(x, 4) for x in other]}
            half = next(t for t, v in enumerate(apart) if v < 0.5)
            print(f"{name:7s} room {room}: still differ after 4/8/16/40 requests {apart[4]:.3f} {apart[8]:.3f} {apart[16]:.3f} {apart[40]:.4f}, "
                  f"distance between them the same: {max(abs(x - y) for x, y in zip(true, apart)) < 1e-9}; "
                  f"distance from settled: {left[4]:.3f} {left[8]:.3f} {left[16]:.3f}, other start {other[4]:.3f} {other[8]:.3f} {other[16]:.3f}; below 1/2 from {half}")
        result[name] = full
        # the settled order: most recent key is a with p_a, the next one b with p_b / (1 - p_a), ...
        last = laws[-1]
        whole = [i for i, s in enumerate(states) if len(s) == N]
        guess = []
        for i in whole:
            left, q = 1.0, 1.0
            for k in states[i]:
                q *= p[k] / left
                left -= p[k]
            guess.append(q)
        print(f"{name}: distance between the order after {STEPS} requests and the product formula: {np.abs(last[whole] - guess).sum() / 2 + last.sum() - last[whole].sum():.2e}")
        # stationary: one more request leaves the product formula as it was
        q = np.zeros(len(states)); q[whole] = guess
        at = {s: i for i, s in enumerate(states)}
        new = np.zeros(len(states))
        for i in whole:
            s = states[i]
            for k in range(N):
                new[at[(k,) + tuple(x for x in s if x != k)]] += p[k] * q[i]
        print(f"{name}: change of the formula in one request: {np.abs(new - q).max():.1e}")

    # the moment of filling isn't a fair moment to look
    for name, p in POPULAR.items():
        goal, now = settled(p, 4), when_full(p, 4)
        newest = lambda law, k: sum(w for s, w in law.items() if s[0] == k)
        sets = lambda law: {c: sum(law.get(s, 0) for s in itertools.permutations(c)) for c in itertools.combinations(range(N), 4)}
        x, y = sets(goal), sets(now)
        print(f"{name}, room 4, when it is just full against settled: A newest {newest(now, 0):.3f} {newest(goal, 0):.3f}, "
              f"H newest {newest(now, N - 1):.3f} {newest(goal, N - 1):.3f}, distance {sum(abs(now.get(s, 0) - w) for s, w in goal.items()) / 2:.3f}, "
              f"which keys, whatever the order: {sum(abs(x[c] - y[c]) for c in x) / 2:.1e}")

    # any stream at all: after `room` different keys two LRU caches are equal
    rnd = random.Random(1)
    bad = 0
    for _ in range(20000):
        n, room = rnd.randint(2, 9), rnd.randint(1, 8)
        x, y = [rnd.sample(range(n + 8), room) for _ in range(2)]
        seen = set()
        for _ in range(40):
            k = rnd.randrange(n) if rnd.random() < 0.5 else (max(seen) if seen else 0)
            x, y = lru(x, k, room), lru(y, k, room)
            seen.add(k)
            if len(seen) >= room and x != y:
                bad += 1
    print("20,000 made-up streams: LRU caches that differ after `room` different keys:", bad)

    # FIFO: a hit doesn't reorder, so two caches may never agree
    def fifo(q, k):
        return q if k in q else [k] + q[:-1]
    x, y = ["a", "b"], ["b", "a"]
    for k in "abababab":
        x, y = fifo(x, k), fifo(y, k)
    print("FIFO on a, b, a, b, ... from (a, b) and (b, a):", x, y)

    # a big cache, simulated: how long until it is warm
    n, room = 100_000, 10_000
    w = 1 / np.arange(1, n + 1)
    w /= w.sum()
    rng = np.random.default_rng(5)
    need, early = [], []
    for _ in range(20):
        ks = rng.choice(n, size=200_000, p=w)
        cold, warm = OrderedDict(), None
        seen = 0
        hits = 0
        for t, k in enumerate(ks, 1):
            if k in cold:
                cold.move_to_end(k); hits += 1
            else:
                cold[k] = True
            if len(cold) == room:
                break
        need.append(t); early.append(hits / t)
    print(f"{n} keys, popularity 1/rank, room for {room}: warm after {np.mean(need):.0f} requests on average (sd of a run {np.std(need, ddof=1):.0f}, 20 runs), hit rate until then {np.mean(early):.3f}")
    # the exact settled hit rate through the look-back: simulate from a warm cache
    ks = rng.choice(n, size=1_200_000, p=w)
    c, hits, count = OrderedDict(), 0, 0
    warm = False
    for k in ks:
        if k in c:
            c.move_to_end(k)
            hits += warm; 
        else:
            c[k] = True
            if len(c) > room:
                c.popitem(last=False)
                warm = True
        count += warm
    print(f"hit rate of the warm cache over {count} requests: {hits / count:.3f}")
    Path(__file__).with_name("caches.json").write_text(json.dumps(result, separators=(",", ":")))
