"""Reference for the MaekawaGrid figure: quorum checks and deadlock search.

Usage: python3 maekawa_ref.py maekawa-cases.json [seed]

Written separately from the figure's TypeScript. For a set of quorum systems
(the figure's presets and random ones, N = 3 to 9) and sets of concurrent
requesters it records:

- the pairs of processes whose quorums share no voter, by brute force;
- whether a deadlock is reachable and, as a count and the SHA-256 of their
  sorted list in compact JSON, every deadlocked state (which requester holds
  each vote, and which requesters already finished) reachable under basic Maekawa voting, found by
  breadth-first search over vote assignments (or, past 150,000 states, only
  whether one exists, by depth-first search), where a free voter may give its
  vote to any requester still waiting for it, since the network may delay
  any request;
- for N <= 5, the same question answered by a message-level model with FIFO
  arbiter queues, in which every delivery order of the request messages is
  explored, to check that the vote-assignment search loses nothing.
"""
import hashlib
import json
import random
import sys
from collections import deque
from itertools import combinations


def cyclic(n, d):
    return [sorted({(i + x) % n for x in d}) for i in range(n)]


def grid(k):
    return [sorted({(i // k) * k + c for c in range(k)} | {r * k + i % k for r in range(k)}) for i in range(k * k)]


def disjoint_pairs(q):
    return [[i, j] for i, j in combinations(range(len(q)), 2) if not set(q[i]) & set(q[j])]


def step(q, holder, done, v, r):
    h = list(holder)
    h[v] = r
    d = done
    if all(h[x] == r for x in q[r]):
        d = done | {r}
        for x in q[r]:
            h[x] = -1
    return tuple(h), d


def lazy_exists(q, reqs):
    """Depth-first: is any deadlock reachable? (For systems too large to enumerate.)"""
    n = len(q)
    live = [r for r in reqs if q[r]]
    seen = set()
    stack = [(tuple([-1] * n), frozenset())]
    while stack:
        holder, done = stack.pop()
        if (holder, done) in seen:
            continue
        seen.add((holder, done))
        waiting = [r for r in live if r not in done]
        moves = [(v, r) for v in range(n) if holder[v] == -1 for r in waiting if v in q[r]]
        if not moves and waiting:
            return True
        stack += [step(q, holder, done, v, r) for v, r in moves]
    return False


def lazy_deadlocks(q, reqs, limit=150_000):
    n = len(q)
    live = [r for r in reqs if q[r]]
    start = (tuple([-1] * n), frozenset())
    seen, dead = {start}, set()
    todo = deque([start])
    while todo:
        holder, done = todo.popleft()
        waiting = [r for r in live if r not in done]
        moves = [(v, r) for v in range(n) if holder[v] == -1 for r in waiting if v in q[r]]
        if not moves:
            if waiting:
                dead.add((holder, done))
            continue
        for v, r in moves:
            s = step(q, holder, done, v, r)
            if s not in seen:
                seen.add(s)
                todo.append(s)
        if len(seen) > limit:
            return None, len(seen)
    return dead, len(seen)


def fifo_deadlocks(q, reqs):
    """Message-level model: requests in flight, FIFO queues at each arbiter."""
    n = len(q)
    live = [r for r in reqs if q[r]]
    start = (frozenset((r, v) for r in live for v in q[r]), tuple(() for _ in range(n)), tuple([-1] * n), frozenset())
    seen, dead = {start}, set()
    todo = [start]
    while todo:
        flight, queues, holder, done = todo.pop()
        if not flight:
            waiting = [r for r in live if r not in done]
            if waiting:
                dead.add((holder, done))
            continue
        for (r, v) in flight:
            f = flight - {(r, v)}
            qs = [list(x) for x in queues]
            h = list(holder)
            d = set(done)
            if h[v] == -1:
                h[v] = r
            else:
                qs[v].append(r)
            # A requester holding every vote enters, leaves and releases;
            # each arbiter it frees grants the head of its queue, which may
            # complete another requester in turn.
            changed = True
            while changed:
                changed = False
                for p in live:
                    if p not in d and all(h[x] == p for x in q[p]):
                        d.add(p)
                        for x in q[p]:
                            h[x] = qs[x].pop(0) if qs[x] else -1
                        changed = True
            s = (f, tuple(tuple(x) for x in qs), tuple(h), frozenset(d))
            if s not in seen:
                seen.add(s)
                todo.append(s)
    return dead


def digest(states):
    """Count and SHA-256 of the sorted [holder, done] list, written as compact JSON."""
    rows = sorted([list(h), sorted(d)] for h, d in states)
    return len(rows), hashlib.sha256(json.dumps(rows, separators=(",", ":")).encode()).hexdigest()


def case(name, q, reqs, fifo):
    dead, states = lazy_deadlocks(q, reqs)
    out = {"name": name, "q": q, "reqs": reqs, "disjoint": disjoint_pairs(q)}
    if dead is None:
        out["exists"] = lazy_exists(q, reqs)
    else:
        count, sha = digest(dead)
        out.update(exists=bool(dead), states=states, deadlocks=count, sha256=sha)
    if fifo and dead is not None:
        fd = fifo_deadlocks(q, reqs)
        out["fifo_deadlock"] = bool(fd)
        out["fifo_sha256"] = digest(fd)[1]
    return out


def main(out, seed=11):
    rng = random.Random(seed)
    cases = [
        case("cyclic7", cyclic(7, [0, 1, 3]), list(range(7)), False),
        case("grid9", grid(3), list(range(9)), False),
        case("grid4", grid(2), list(range(4)), True),
        case("coord5", [[0]] * 5, list(range(5)), True),
        case("all5", [list(range(5))] * 5, list(range(5)), False),
        case("all3", [list(range(3))] * 3, list(range(3)), True),
        case("cyclic3", cyclic(3, [0, 1]), [0, 1, 2], True),
    ]
    while len(cases) < 160:
        n = rng.randint(3, 9)
        p = rng.uniform(0.15, 0.6)
        q = [sorted(v for v in range(n) if rng.random() < p) for _ in range(n)]
        reqs = sorted(r for r in range(n) if rng.random() < 0.8) or [0]
        small = n <= 5 and sum(len(q[r]) for r in reqs) <= 9
        cases.append(case(f"random{len(cases)}", q, reqs, small))
    with open(out, "w") as f:
        json.dump(cases, f, separators=(",", ":"))


if __name__ == "__main__":
    main(sys.argv[1], *(int(x) for x in sys.argv[2:3]))
