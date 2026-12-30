"""Checks max_flow.py, the listing on the page, and the claims made beside it.

    python3 check_max_flow.py        # needs networkx

- 2,000 random networks, with antiparallel and parallel arrows: the flow equals
  NetworkX's, the set returned holds s and not t, and the arrows leaving it have
  exactly the flow as their total capacity.
- The diamond: two pushes with the fewest arrows first, 2,000 when every other
  path is made to use the middle arrow.
- P1: the split network counts vertex-disjoint paths as NetworkX does.
- P3: the wall read off the matching network is a smallest vertex cover, found
  again by trying every set.
"""

import itertools
import random
from collections import Counter

import networkx as nx

from max_flow import max_flow

FIGURE = [(a[0], a[1], int(a[2:])) for a in "sa7 sb7 ab6 ac6 ad7 bd5 ct7 dt7".split()]


def leaving(arrows, inside):
    return sum(c for u, v, c in arrows if u in inside and v not in inside)


assert max_flow(FIGURE, "s", "t") == (12, {"s", "b"})
assert max_flow([], "s", "t") == (0, {"s"})

rng = random.Random(1)
for _ in range(2000):
    n = rng.randint(2, 9)
    arrows = [(*rng.sample(range(n), 2), rng.randint(0, 9)) for _ in range(rng.randint(0, 3 * n))]
    total = Counter()
    for u, v, c in arrows:
        total[u, v] += c
    g = nx.DiGraph()
    g.add_nodes_from(range(n))
    g.add_edges_from((u, v, {"capacity": c}) for (u, v), c in total.items())
    sent, inside = max_flow(arrows, 0, n - 1)
    assert sent == nx.maximum_flow_value(g, 0, n - 1) == leaving(arrows, inside)
    assert 0 in inside and n - 1 not in inside


def pushes(routes, big=1000):
    """Follows the given routes round and round on the diamond until none has room."""
    room = Counter({("s", "a"): big, ("s", "b"): big, ("a", "t"): big, ("b", "t"): big, ("a", "b"): 1})
    count = sent = 0
    while True:
        moved = False
        for r in routes:
            steps = list(zip(r, r[1:]))
            amount = min(room[e] for e in steps)
            if amount:
                for u, v in steps:
                    room[u, v] -= amount
                    room[v, u] += amount
                count, sent, moved = count + 1, sent + amount, True
        if not moved:
            return count, sent


assert pushes(["sat", "sbt"]) == (2, 2000)
assert pushes(["sabt", "sbat"]) == (2000, 2000)

for _ in range(300):
    n = rng.randint(4, 9)
    g = nx.gnp_random_graph(n, rng.uniform(0.2, 0.7), seed=rng.randrange(10**9))
    order = rng.sample(range(n), n)
    k, m = rng.randint(1, n // 2), rng.randint(1, n // 2)
    S, T = order[:k], order[k:k + m]
    arrows = [((v, "in"), (v, "out"), 1) for v in g]
    arrows += [((a, "out"), (b, "in"), 1) for u, v in g.edges for a, b in ((u, v), (v, u))]
    arrows += [("s", (v, "in"), 1) for v in S] + [((v, "out"), "t", 1) for v in T]
    h = g.copy()
    h.add_edges_from([("s", v) for v in S] + [(v, "t") for v in T])
    assert max_flow(arrows, "s", "t")[0] == nx.node_connectivity(h, "s", "t")

for _ in range(300):
    X, Y = [("x", i) for i in range(rng.randint(1, 5))], [("y", i) for i in range(rng.randint(1, 5))]
    edges = [(x, y) for x in X for y in Y if rng.random() < 0.4]
    n = len(X) + len(Y)
    arrows = [("s", x, 1) for x in X] + [(y, "t", 1) for y in Y] + [(x, y, n + 1) for x, y in edges]
    sent, inside = max_flow(arrows, "s", "t")
    cover = {x for x in X if x not in inside} | {y for y in Y if y in inside}
    assert all(x in cover or y in cover for x, y in edges) and len(cover) == sent
    smallest = next(k for k in range(n + 1) for c in itertools.combinations(X + Y, k) if all(x in c or y in c for x, y in edges))
    assert smallest == sent

print("all checks pass")
