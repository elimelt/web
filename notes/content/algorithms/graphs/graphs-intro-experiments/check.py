"""Checks storage.py and every number in the note. Needs networkx.

python3 check.py > check.txt        # also writes one_graph.json, which the figure is tested against
"""
import json
import random
import sys
from collections import deque
from fractions import Fraction
from itertools import combinations
from pathlib import Path

import networkx as nx

from storage import build_adjacency_list, build_adjacency_matrix


def search(n, neighbors):
    """Breadth-first search of the whole graph. neighbors(u) yields v, and None for a slot that names nobody."""
    seen, opened, read = set(), 0, 0
    for s in range(n):
        if s in seen:
            continue
        seen.add(s)
        queue = deque([s])
        while queue:
            opened += 1
            for v in neighbors(queue.popleft()):
                read += 1
                if v is not None and v not in seen:
                    seen.add(v)
                    queue.append(v)
    assert len(seen) == n
    return opened, read


# The two builders against networkx, and everything the note says counts the 2m ends.
rnd = random.Random(1)
for _ in range(1000):
    n = rnd.randint(1, 12)
    pairs = list(combinations(range(n), 2))
    edges = [p if rnd.random() < 0.5 else p[::-1] for p in pairs if rnd.random() < rnd.choice((0.1, 0.4, 0.9))]
    g = nx.Graph()
    g.add_nodes_from(range(n))
    g.add_edges_from(edges)
    lists, table = build_adjacency_list(n, edges), build_adjacency_matrix(n, edges)
    m = g.number_of_edges()
    degree = [g.degree(v) for v in range(n)]
    assert [sorted(a) for a in lists] == [sorted(g[v]) for v in range(n)]
    assert table == nx.to_numpy_array(g, nodelist=range(n), dtype=int).tolist()
    assert degree == [len(a) for a in lists] == [sum(row) for row in table]
    assert sum(degree) == 2 * m <= n * n - n
    assert sum(d % 2 for d in degree) % 2 == 0
    assert search(n, lambda u: lists[u]) == (n, 2 * m)
    assert search(n, lambda u: [v if one else None for v, one in enumerate(table[u])]) == (n, n * n)
    if m:  # over entries against over vertices: equal only when all degrees are equal
        entries, vertices = Fraction(sum(d * d for d in degree), 2 * m), Fraction(2 * m, n)
        assert entries >= vertices and (entries == vertices) == (len(set(degree)) == 1)
print("1,000 random graphs: builders, degree sum, odd degrees, slots read by a search, the two averages: ok")

EDGES = [(0, 1), (0, 2), (1, 2), (2, 3)]
lists, table = build_adjacency_list(5, EDGES), build_adjacency_matrix(5, EDGES)
Path(__file__).with_name("one_graph.json").write_text(json.dumps({"n": 5, "edges": EDGES, "lists": lists, "table": table}) + "\n")
degree = [len(a) for a in lists]
print("degrees", degree, "mean", sum(degree) / 5, "mean over the entries", sum(degree[v] for a in lists for v in a) / 8)
for v, a in enumerate(lists):
    print(" ", v, "degree", degree[v], "neighbors'", [degree[w] for w in a], "mean", round(sum(degree[w] for w in a) / len(a), 2) if a else None)

n = 1000
print(f"n = {n}: pairs {n * (n - 1) // 2:,}, bit table {n * n // 8:,} bytes")
even = n * n / 64
print(f"  32-bit entries alone: equal at m = {even:,.0f}, {even / (n * (n - 1) / 2):.1%} of all pairs")
even = (n * n - 64 * (n + 1)) / 64
print(f"  with 64-bit offsets:  equal at m = {even:,.0f}, {even / (n * (n - 1) / 2):.1%} of all pairs")
rows = build_adjacency_matrix(n, [])
print(f"  the Python table: {sum(map(sys.getsizeof, rows)):,} bytes, {sys.getsizeof([0] * 1000) - sys.getsizeof([])} of them the cells of one row")
size = lambda rows: sum(map(sys.getsizeof, rows))
pairs = list(combinations(range(n), 2))
rnd.shuffle(pairs)
for share in (0.5, 0.8, 0.85, 0.9, 1):
    print(f"  the Python lists with {share:.0%} of all pairs joined: {size(build_adjacency_list(n, pairs[:int(share * len(pairs))])):,} bytes")

n, m = 721e6, 68.7e9  # Ugander et al. (2011), abstract
print(f"Facebook 2011: {2 * m / n:.1f} friends each, one cell in {n * n / (2 * m) / 1e6:.2f} million")
print(f"  table {n * n / 8 / 1e15:.0f} PB, lists {2 * m * 4 / 1e9:.0f} GB, one row {n / 8 / 1e6:.0f} MB, one list {2 * m / n * 4:.0f} bytes")

g = nx.complete_graph(10)
g.remove_edge(0, 1)
ahead = sum(g.degree(v) > sum(g.degree(w) for w in g[v]) / g.degree(v) for v in g)
print(f"complete graph on 10 vertices less one edge: {ahead} of 10 have more neighbors than their neighbors' mean")
