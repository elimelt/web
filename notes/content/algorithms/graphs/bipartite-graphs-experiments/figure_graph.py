"""The nine-vertex graph of the figure: what every start and every cut shows.

  python3 figure_graph.py > figure_graph.json

Painting is breadth first, neighbors in alphabetical order. Needs networkx.
"""
import json
import sys
from collections import deque

import networkx as nx

from two_sides import two_sides

EDGES = "ad ae ai bg bh bi cd ci ef eg eh fi".split()


def paint(g, s):
    side, clash, todo = {s: 0}, set(), deque([s])
    while todo:
        u = todo.popleft()
        for v in sorted(g[u]):
            if v not in side:
                side[v] = 1 - side[u]
                todo.append(v)
            elif side[v] == side[u]:
                clash.add("".join(sorted(u + v)))
    assert len(side) == len(g)
    return "".join(str(side[v]) for v in sorted(g)), sorted(clash)


g = nx.Graph(tuple(e) for e in EDGES)
assert nx.check_planarity(g)[0]
states = []
for cut in [None, *EDGES]:
    h = g.copy()
    if cut:
        h.remove_edge(*cut)
    odd = sorted("".join(c) for c in nx.simple_cycles(h) if len(c) % 2)
    assert (not odd) == nx.is_bipartite(h)
    for s in sorted(h):
        side, clash = paint(h, s)
        states.append({"cut": cut, "start": s, "side": side, "clash": clash, "odd": odd})
whole = states[0]["odd"]
on_all = [e for e in EDGES if all(e in {"".join(sorted(p)) for p in zip(c, c[1:] + c[:1])} for c in whole)]
reported = two_sides({s: sorted(g[s]) for s in sorted(g)})[1]
json.dump({"edges": EDGES, "on_every_odd_cycle": on_all, "reported_by_two_sides": reported, "states": states}, sys.stdout, indent=0)
print()
