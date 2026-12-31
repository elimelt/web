#!/usr/bin/env python3
"""Requests that reach a lock's cache lines when the lock changes hands.

A model with one simplification: the home of a line serves its requests one
at a time, in order of arrival, and a core reacts to an answer at once. Each
core caches a line in state M, S or I. A load needs S or M, a store or an
atomic exchange needs M. A core that spins on a load asks again as soon as
its copy is invalidated.

Usage: python3 handover.py > handover.json
"""
import json
import random
from collections import deque


class Line:
    def __init__(self, value, sharers=()):
        self.value, self.owner, self.sharers = value, None, set(sharers)
        self.queue, self.log = deque(), []

    def serve(self):
        """Serves the oldest request; returns it and the cores that lost their copy."""
        core, kind = self.queue.popleft()
        self.log.append((kind, core))
        held = self.sharers | ({self.owner} - {None})
        if kind == "r":
            self.sharers, self.owner = held | {core}, None
            return core, kind, set()
        self.sharers, self.owner = set(), core
        return core, kind, held - {core}


def ttas(n):
    """One release with n waiters. Returns (requests until the next owner is in, all)."""
    line = Line(1, range(n + 1))
    line.queue.append((0, "W"))
    entered = None
    while line.queue:
        core, kind, lost = line.serve()
        if kind == "W":
            line.value = 0
        elif kind == "r" and line.value == 0:
            line.queue.append((core, "x"))
        elif kind == "x":
            if line.value == 0:
                line.value, entered, winner = 1, len(line.log), core
        for c in sorted(lost):
            waiting = any(q == c for q, _ in line.queue)
            if c and not waiting and (entered is None or c != winner):
                line.queue.append((c, "r"))
    return entered, len(line.log)


def ticket(n, rng):
    """The waiters' loads arrive in random order; waiter 1 is next."""
    line = Line(0, range(n + 1))
    line.queue.append((0, "W"))
    entered = None
    while line.queue:
        core, kind, lost = line.serve()
        if kind == "W":
            line.value = 1
        elif core == line.value:
            entered = len(line.log)
        lost = [c for c in lost if c]
        rng.shuffle(lost)
        line.queue.extend((c, "r") for c in lost)
    return entered, len(line.log)


def mcs(n):
    """Holder 0 loads its node, which waiter 1 wrote, then stores to waiter 1's."""
    own, successor = Line(1), Line(1, [1])
    own.owner = 1
    own.queue.append((0, "r"))
    own.serve()
    successor.queue.append((0, "W"))
    _, _, lost = successor.serve()
    assert lost == {1}
    successor.queue.append((1, "r"))
    successor.serve()
    total = len(own.log) + len(successor.log)
    return total, total


def tas(n):
    """Every waiter always has an exchange in the queue, so the total has no end."""
    line = Line(1)
    line.queue.extend((c, "x") for c in range(1, n + 1))
    line.queue.append((0, "W"))
    while True:
        core, kind, _ = line.serve()
        if kind == "W":
            line.value = 0
        elif line.value == 0:
            return len(line.log), None
        else:
            line.queue.append((core, "x"))


def main():
    rng = random.Random(1)
    out = {"one_release": {}, "until_all_have_had_it": {}}
    for n in list(range(1, 9)) + [16, 64]:
        t = [ticket(n, rng) for _ in range(4000)]
        out["one_release"][n] = {
            "tas": tas(n), "ttas": ttas(n), "mcs": mcs(n),
            "ticket": [round(sum(a for a, _ in t) / len(t), 1), t[0][1]],
        }
    for n in (4, 16, 64):
        out["until_all_have_had_it"][n] = {
            "ttas": sum(ttas(k)[1] for k in range(1, n + 1)),
            "ticket": sum(ticket(k, rng)[1] for k in range(1, n + 1)),
            "mcs": sum(mcs(k)[1] for k in range(1, n + 1)),
        }
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
