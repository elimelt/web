"""Fixtures for the tests of the first version of the figure: random graphs run through bipartite.py,
each result checked against NetworkX first.

  python3 figure_reference.py > figure_fixtures.json
"""
import json
import random
import sys

import networkx as nx
from networkx.algorithms import bipartite as nxb

from bipartite import hopcroft_karp, two_color

rng = random.Random(20261207)
colour_cases, match_cases = [], []

for case in range(250):
    n = rng.randint(1, 12)
    p = rng.choice([0.1, 0.2, 0.35, 0.6])
    edges = [(u, v) for u in range(n) for v in range(u, n) if (rng.random() < 0.03 if u == v else rng.random() < p)]
    if case % 2 == 0:  # bias half the cases towards bipartite graphs
        side = [rng.randint(0, 1) for _ in range(n)]
        edges = [(u, v) for u, v in edges if side[u] != side[v] or rng.random() < 0.05]
    G = {v: sorted({b for a, b in edges if a == v} | {a for a, b in edges if b == v}) for v in range(n)}
    ok, res = two_color(G)
    H = nx.Graph()
    H.add_nodes_from(range(n))
    H.add_edges_from(edges)
    assert ok == nx.is_bipartite(H), case
    if ok:
        assert all(res[u] != res[v] for u, v in edges)
    else:
        k = len(res)
        assert k % 2 == 1 and len(set(res)) == k
        assert all(res[(i + 1) % k] in G[res[i]] for i in range(k))
    colour_cases.append({"n": n, "edges": edges, "bipartite": ok, "cycle": None if ok else res})

for case in range(400):
    nl, nr = rng.randint(1, 12), rng.randint(1, 12)
    if case < 200:
        p = rng.choice([0.1, 0.2, 0.35, 0.6])
        edges = [(x, y) for x in range(nl) for y in range(nr) if rng.random() < p]
    else:  # sparse: each left vertex has 1 to 3 neighbours, which needs more phases
        edges = sorted({(x, rng.randrange(nr)) for x in range(nl) for _ in range(rng.randint(1, 3))})
    adj = [[y for a, y in edges if a == x] for x in range(nl)]
    mate, phases, (cover_l, cover_r) = hopcroft_karp(adj, nr)
    size = sum(m is not None for m in mate)
    B = nx.Graph()
    B.add_nodes_from(("x", x) for x in range(nl))
    B.add_nodes_from(("y", y) for y in range(nr))
    B.add_edges_from((("x", x), ("y", y)) for x, y in edges)
    ref = nxb.hopcroft_karp_matching(B, top_nodes=[("x", x) for x in range(nl)])
    assert size == len(ref) // 2, case
    assert len(cover_l) + len(cover_r) == size
    assert all(x in cover_l or y in cover_r for x, y in edges)
    assert all(m is None or (x, m) in edges for x, m in enumerate(mate))
    assert all(a < b for a, b in zip(phases, phases[1:]))
    match_cases.append({"nl": nl, "nr": nr, "edges": edges, "mate": mate, "phases": phases, "cover": [cover_l, cover_r]})

json.dump({"networkx": nx.__version__, "colour": colour_cases, "matching": match_cases}, sys.stdout, separators=(",", ":"))
print()
