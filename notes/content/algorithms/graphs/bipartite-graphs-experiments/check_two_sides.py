"""Checks the claims of the bipartite-graphs note. Needs networkx.

  python3 check_two_sides.py
"""
import itertools
import json
import math
import random
from pathlib import Path

import networkx as nx

from bipartite import hopcroft_karp
from two_sides import two_sides


def proper(side, g):
    return all(side[u] != side[v] for u, v in g.edges)


def odd_cycle(c, g):
    ends = zip(c, c[1:] + c[:1])
    return len(c) % 2 == 1 and len(set(c)) == len(c) and all(g.has_edge(*e) for e in ends)


rng = random.Random(3)
split = 0
for t in range(4000):
    n = rng.randint(1, 9)
    g = nx.gnp_random_graph(n, rng.random() * 0.6, seed=rng.randint(0, 10**9))
    if t % 20 == 0:
        g.add_edge(0, 0)  # a vertex joined to itself
    order = list(g)
    rng.shuffle(order)
    G = {v: rng.sample(list(g[v]), len(g[v])) for v in order}
    side, c = two_sides(G)
    assert (side is not None) == nx.is_bipartite(g)
    if side is None:
        assert odd_cycle(c, g)
        continue
    split += 1
    assert set(side) == set(g) and proper(side, g)
    if n <= 7:
        ways = sum(proper(x, g) for x in itertools.product((0, 1), repeat=n))
        assert ways == 2 ** nx.number_connected_components(g)
print(f"two_sides agrees with networkx on 4000 random graphs, {split} of them bipartite;")
print("every cycle returned is a simple odd cycle; c components have 2^c colorings")


# The graph of the figure: what this code reports there, by its start
f = nx.Graph(tuple(e) for e in "ad ae ai bg bh bi cd ci ef eg eh fi".split())
for s in "ag":
    c = two_sides({v: sorted(f[v]) for v in [s, *sorted(set(f) - {s})]})[1]
    assert odd_cycle(c, f)
    print(f"figure graph from {s}: cycle {'-'.join(c)}, reported at the edge {c[-1]}-{c[0]}")

# Hopcroft-Karp: the size, a cover as large, path lengths that grow, the bound
for t in range(3000):
    a, b = rng.randint(1, 12), rng.randint(1, 12)
    adj = [[y for y in range(b) if rng.random() < 0.2] for _ in range(a)]
    mate, lengths, (left, right) = hopcroft_karp(adj, b)
    h = nx.Graph((("x", x), ("y", y)) for x in range(a) for y in adj[x])
    size = sum(m is not None for m in mate)
    top = [v for v in h if v[0] == "x"]
    assert size == len(nx.bipartite.maximum_matching(h, top)) // 2 == len(left) + len(right)
    assert all(x in left or y in right for x in range(a) for y in adj[x])
    assert all(p < q for p, q in zip(lengths, lengths[1:])) and len(lengths) <= 2 * math.isqrt(size)
print("hopcroft_karp agrees with networkx on 3000 random graphs; path lengths grow, the bound holds")


# Maximum matching and minimum cover, by brute force
def matching(g):
    es = list(g.edges)
    return max(r for r in range(len(es) + 1) for m in itertools.combinations(es, r) if len({v for e in m for v in e}) == 2 * r)


def cover(g):
    return min(r for r in range(len(g) + 1) for c in itertools.combinations(g, r) if all(u in c or v in c for u, v in g.edges))


for n in range(3, 10):
    g = nx.cycle_graph(n)
    m, c = matching(g), cover(g)
    assert (m, c) == (n // 2, (n + 1) // 2)
    print(f"cycle of {n}: largest matching {m}, smallest cover {c}")
smallest = [g for g in nx.graph_atlas_g()[1:] if len(g) <= 5 and matching(g) != cover(g)]
assert all(not nx.is_bipartite(g) for g in smallest)
assert nx.is_isomorphic(smallest[0], nx.cycle_graph(3))
print("up to 5 vertices the two differ only in graphs with an odd cycle, first in the triangle")


# Knights: a path over 5 x 5 exists, a round trip can't
def knights(n):
    g = nx.Graph()
    cells = [(r, c) for r in range(n) for c in range(n)]
    g.add_nodes_from(cells)
    g.add_edges_from((a, b) for a, b in itertools.combinations(cells, 2) if {abs(a[0] - b[0]), abs(a[1] - b[1])} == {1, 2})
    return g


g = knights(5)
assert nx.is_bipartite(g) and all((sum(a) + sum(b)) % 2 for a, b in g.edges)


def tour(path, left):
    """Warnsdorff's rule with backtracking: the most confined square first."""
    if not left:
        return path
    for v in sorted((v for v in g[path[-1]] if v in left), key=lambda v: (sum(w in left for w in g[v]), v)):
        done = tour(path + [v], left - {v})
        if done:
            return done
    return None


path = tour([(0, 0)], frozenset(g) - {(0, 0)})
grid = [[path.index((r, c)) + 1 for c in range(5)] for r in range(5)]
assert all(g.has_edge(a, b) for a, b in zip(path, path[1:])) and len(set(path)) == 25
assert all((r + c) % 2 != grid[r][c] % 2 for r in range(5) for c in range(5))
print("5 x 5 path:")
for row in grid:
    print(" ".join(f"{x:2}" for x in row))

# The recorded runs: phases against the bound proved in the note
for r in json.loads((Path(__file__).parent / "summary.json").read_text()):
    bound = 2 * math.isqrt(r["matching"])
    assert max(r["phases"]) <= bound
    side = "right" if r["left_is_file_right_side"] else "left"
    print(f"{r['graph']} from the {side}: matching {r['matching']}, phases {r['phases'][0]}-{r['phases'][-1]}, bound {bound},", f"edges looked at: Hopcroft-Karp {r['hk_scans_median']}, Kuhn {r['kuhn_scans_median']}")
