"""Does the ring really stop a network? A wormhole mesh with small buffers.

Every tile reads LINES lines, each from a random controller, with at most
WINDOW unanswered. A request is 1 flit and a reply 5. Every link moves one
flit a cycle into a buffer of DEPTH flits at its far end. A packet owns the
buffer from its first flit to its last (wormhole). Each tile puts at most one
flit a cycle into the network and takes one out.

  shared    requests and replies use the same buffer
  separate  each class has its own

A controller holds at most PENDING requests whose replies have not left. When
it is full it takes no more, and requests wait in the network ("full
controllers"). With PENDING = None it always takes them, so only the routes
can close a ring.

A run has locked when a whole cycle passes in which no flit can move.

Run: python3 mesh_deadlock.py > mesh-deadlock.txt     (about 8 minutes)
"""
import random
from collections import deque

from mesh_checks import PLACES
from mesh_load import TILES, route

LINES, WINDOW, DEPTH = 200, 16, 4


def run(controllers, turned, separate, pending, seed):
    """Returns (locked, cycles, share of the reads answered)."""
    rnd = random.Random(seed)
    links = {}
    for t in TILES:
        for u in TILES:
            for hop in route(t, u):
                links.setdefault(hop, len(links))
    lanes = 2 if separate else 1
    buf = [[deque() for _ in range(lanes)] for _ in links]
    owner = [[None] * lanes for _ in links]
    # Everything waiting to enter at a tile: requests and replies.
    want = {t: [deque(), deque()] for t in TILES}
    to_ask = {t: LINES for t in TILES}
    flying = dict.fromkeys(TILES, 0)
    held = dict.fromkeys(controllers, 0)
    paths = {}
    arriving = {t: [] for t in TILES}
    leaving = {t: [] for t in TILES}
    for (a, b), i in links.items():
        arriving[b].append(i)
        leaving[a].append(i)

    def path(a, b, x_first):
        key = (a, b, x_first)
        if key not in paths:
            paths[key] = [links[h] for h in route(a, b, x_first)]
        return paths[key]

    # A flit is (packet, hop, is_last). A packet is [class, path, tile, controller].
    answered, clock = 0, 0
    total = LINES * len(TILES)
    while answered < total:
        clock += 1
        moved = False
        for t in TILES:
            while to_ask[t] and flying[t] < WINDOW:
                to_ask[t] -= 1
                c = rnd.choice(controllers)
                if c == t:
                    answered += 1
                    moved = True
                    continue
                flying[t] += 1
                p = [0, path(t, c, True), t, c]
                want[t][0].append((p, -1, True))
        room = {(i, v): DEPTH - len(buf[i][v]) for i in range(len(links)) for v in range(lanes)}
        moves = []
        for t in TILES:
            queues = [buf[i][v] for i in arriving[t] for v in range(lanes)]
            sources = queues + [want[t][0], want[t][1]]
            rnd.shuffle(sources)
            used, entered = set(), False
            for q in sources:
                if not q:
                    continue
                p, hop, last = q[0]
                enters = hop < 0
                if enters and entered:
                    continue
                if hop + 1 == len(p[1]):
                    out = "eject"
                else:
                    out = p[1][hop + 1]
                if out in used:
                    continue
                if out == "eject":
                    if p[0] == 0 and pending is not None and held[p[3]] >= pending:
                        continue
                else:
                    v = p[0] if separate else 0
                    if owner[out][v] not in (None, id(p)) or room[out, v] == 0:
                        continue
                used.add(out)
                entered |= enters
                moves.append((q, out))
        for q, out in moves:
            moved = True
            p, hop, last = q.popleft()
            if out == "eject":
                if p[0] == 0:
                    t, c = p[2], p[3]
                    held[c] += 1
                    back = [1, path(c, t, not turned), t, c]
                    want[c][1].extend((back, -1, i == 4) for i in range(5))
                elif last:
                    answered += 1
                    flying[p[2]] -= 1
                continue
            v = p[0] if separate else 0
            owner[out][v] = None if last else id(p)
            buf[out][v].append((p, hop + 1, last))
            if hop < 0 and p[0] == 1 and last:
                held[p[3]] -= 1
        if not moved:
            return True, clock, answered / total
    return False, clock, 1.0


if __name__ == "__main__":
    print(f"{LINES} lines a tile, {WINDOW} unanswered at most, buffers of {DEPTH} flits, 5 seeds")
    print(f"{'':28}{'replies':9}{'controllers':13}{'buffers':10}locked  cycles")
    for name in ("two edges, columns 2 to 5", "two edges, staggered"):
        for turned in (True, False):
            for pending in (None, 4):
                for separate in (False, True):
                    r = [run(PLACES[name], turned, separate, pending, s) for s in range(5)]
                    n = sum(x[0] for x in r)
                    c = sorted(x[1] for x in r)
                    print(f"{name:28}{'Y first' if turned else 'X first':9}"
                          f"{'may fill' if pending else 'never full':13}{'separate' if separate else 'shared':10}"
                          f"{n} of 5  {c[0]} to {c[-1]}", flush=True)
