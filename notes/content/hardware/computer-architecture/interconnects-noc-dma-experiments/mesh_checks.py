"""Checks on mesh_load.py, and the numbers the page takes from it.

Run: python3 mesh_checks.py > mesh-checks.txt     (about a minute)

1. Link counts for the arrangements in the text.
2. The rule for rings, against a search of the dependency graph.
3. Flits moved one by one through unbounded queues: how many cycles
   a line takes, against the count.
4. The two controllers of a 28-core Skylake die.
"""
import itertools
import random
from collections import Counter, defaultdict, deque

from mesh_load import TILES, flits, route

PLACES = {
    "top row": [(x, 0) for x in range(8)],
    "left column": [(0, y) for y in range(8)],
    "one per row and column": [(0, 3), (1, 6), (2, 1), (3, 4), (4, 7), (5, 2), (6, 5), (7, 0)],
    "two edges, columns 2 to 5": [(x, y) for y in (0, 7) for x in (2, 3, 4, 5)],
    "two edges, staggered": [(x, 0 if x % 2 == 0 else 7) for x in range(8)],
}


def busiest(controllers, **kw):
    return max(flits(controllers, **kw).values())


def has_ring(controllers, tiles=TILES, turned=True):
    """Follow every route from link to link and look for a cycle."""
    after = defaultdict(set)
    for t in tiles:
        for c in controllers:
            for r in (route(t, c), route(c, t, not turned)):
                for a, b in zip(r, r[1:]):
                    after[a].add(b)
    state = {}

    def walk(u):
        state[u] = "open"
        for v in after[u]:
            if state.get(v) == "open" or (v not in state and walk(v)):
                return True
        state[u] = "done"
        return False

    return any(u not in state and walk(u) for u in list(after))


def rule(controllers):
    """Two columns with two controllers each."""
    return sum(n > 1 for n in Counter(x for x, _ in controllers).values()) >= 2


def cycles_per_line(controllers, turned, lines=100, seed=1):
    """One flit a cycle on every link and port, queues without limit."""
    rnd = random.Random(seed)
    queue = defaultdict(deque)
    left = 0
    for t in TILES:
        for _ in range(lines):
            c = rnd.choice(controllers)
            if c != t:
                queue["in", t].append((["in", *route(t, c), "out"], 0, t, c, 0))
                left += 5
    clock = 0
    while left:
        clock += 1
        moving = [q.popleft() for q in list(queue.values()) if q]
        rnd.shuffle(moving)
        for path, i, t, c, reply in moving:
            if i + 1 < len(path):
                key = path[i + 1]
                if key == "out":
                    key = ("out", t if reply else c)
                queue[key].append((path, i + 1, t, c, reply))
            elif not reply:
                back = ["in", *route(c, t, not turned), "out"]
                queue["reply", c].extend([(back, 0, t, c, 1)] * 5)
            else:
                left -= 1
    return clock / lines


def skylake():
    """6 x 5 tiles, controllers in place of a core at both ends of one row.

    Every core reads one line, straight from a controller: L3 slices and
    the row of I/O are left out.
    """
    grid = [(x, y) for y in range(5) for x in range(6)]
    for row in (1, 2, 3):
        mcs = [(0, row), (5, row)]
        cores = [t for t in grid if t not in mcs]
        out = []
        for x_first in (False, True):
            load = Counter()
            for t in cores:
                for c in mcs:
                    for link in route(t, c, x_first):
                        load[link] += 1 / 2
                    for link in route(c, t, x_first):
                        load[link] += 5 / 2
            out.append(max(load.values()))
        port = len(cores) * 5 / 2
        print(f"  controllers in row {row}: Y first {out[0]:g}, X first {out[1]:g}, controller port {port:g}")


if __name__ == "__main__":
    print("1. flits on the busiest link (one line per tile)")
    print(f"  {'':28}{'reads':>14}{'writes':>14}   ring if turned and shared")
    print(f"  {'':28}{'X,X':>7}{'X,Y':>7}{'X,X':>7}{'X,Y':>7}")
    for name, cs in PLACES.items():
        n = [busiest(cs, turned=t, out=o, back=b) for o, b in ((1, 5), (5, 1)) for t in (False, True)]
        print(f"  {name:28}" + "".join(f"{v:7.1f}" for v in n) + f"   {has_ring(cs)}")
    print(f"  controller port: 63 x 5 / 8 = {63 * 5 / 8}")
    rnd = random.Random(2)
    seen = {False: [], True: []}
    for _ in range(200):
        cs = list(enumerate(rnd.sample(range(8), 8)))
        for t in seen:
            seen[t].append(busiest(cs, turned=t))
        assert not has_ring(cs)
    for t, v in seen.items():
        print(f"  200 random ones with one per row and column, turned={t}: {min(v):.3f} to {max(v):.3f}")
    worst = max(busiest(rnd.sample(TILES, 8)) for _ in range(3000))
    print(f"  worst of 3000 random arrangements, replies not turned: {worst:.1f}")

    print("2. ring exactly when two columns hold two controllers each")
    for k, most in ((3, 9), (4, 6)):
        small = [(x, y) for y in range(k) for x in range(k)]
        n = 0
        for r in range(1, most + 1):
            for cs in itertools.combinations(small, r):
                assert has_ring(cs, small) == rule(cs), cs
                n += 1
        print(f"  {k} x {k}, up to {most} controllers: {n} arrangements, no exception")
    n = 0
    for _ in range(400):
        cs = rnd.sample(TILES, rnd.randint(2, 8))
        assert has_ring(cs) == rule(cs)
        assert not has_ring(cs, turned=False)
        n += rule(cs)
    print(f"  8 x 8: 400 random arrangements, {n} with a ring, no exception; none with replies X first")

    print("3. cycles per line when the flits are moved (100 lines a tile, two seeds)")
    for name in ("top row", "left column", "one per row and column"):
        for t in (False, True):
            v = [cycles_per_line(PLACES[name], t, seed=s) for s in (1, 2)]
            print(f"  {name:28}turned={t!s:6}{v[0]:6.1f}{v[1]:6.1f}")

    print("4. Skylake, two controllers")
    skylake()
