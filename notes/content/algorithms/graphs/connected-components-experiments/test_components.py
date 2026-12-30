"""Checks components.py against NetworkX on random graphs.

  python3 test_components.py
"""
import random

import networkx as nx

from components import Components, label


class Halving(Components):
    """The page's one-line change: every step also shortens the way."""

    def find(self, x):
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x


def parts(names):
    sets = {}
    for v, name in enumerate(names):
        sets.setdefault(name, set()).add(v)
    return sorted(map(sorted, sets.values()))


def label_every_start(adj):
    """The search without its `if`: a new one starts at every vertex."""
    name, visits = [None] * len(adj), 0
    for start in range(len(adj)):
        seen, queue = {start}, [start]
        for u in queue:
            name[u] = start
            visits += 1
            for v in adj[u]:
                if v not in seen:
                    seen.add(v)
                    queue.append(v)
    return name, visits


rnd = random.Random(3)
for _ in range(500):
    n = rnd.randint(1, 14)
    edges = [(u, v) for u in range(n) for v in range(u) if rnd.random() < 0.12]
    rnd.shuffle(edges)
    g = nx.Graph()
    g.add_nodes_from(range(n))
    g.add_edges_from(edges)
    truth = sorted(map(sorted, nx.connected_components(g)))
    adj = [list(g[v]) for v in range(n)]

    assert parts(label(adj)) == truth
    slow, visits = label_every_start(adj)
    assert parts(slow) == truth
    assert visits == sum(len(c) ** 2 for c in truth)
    for kind in (Components, Halving):
        c = kind(n)
        joined = sum(c.join(u, v) for u, v in edges)
        assert parts([c.find(v) for v in range(n)]) == truth
        assert joined == n - len(truth)

# One-way edges: the names depend on which end comes first.
assert label([[1], []]) == [0, 0] and label([[], [0]]) == [0, 1]
print("500 random graphs: same components as NetworkX")
