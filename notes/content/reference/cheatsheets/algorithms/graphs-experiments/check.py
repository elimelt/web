"""Checks every entry of the graph cheatsheet by brute force on small graphs.

Needs networkx. Run: python3 check.py   (well under a minute)
"""
import random
from collections import Counter, deque
from heapq import heappop, heappush
from itertools import combinations, permutations
from math import log2

import networkx as nx

from graph_sheet import UnionFind, kruskal, prim

rng = random.Random(3)


def graph(n, edges, kind=nx.Graph):
    G = kind()
    G.add_nodes_from(range(n))
    G.add_edges_from(edges)
    return G


def cuts(n):
    for mask in range(1, 2**n - 1):
        yield {v for v in range(n) if mask >> v & 1}


def crossing(edges, S):
    return [e for e in edges if (e[0] in S) != (e[1] in S)]


def cycles(G):
    """Every simple cycle of a graph, as a list of edges."""
    for c in nx.simple_cycles(G):
        yield list(zip(c, c[1:] + c[:1]))


# ---- "It must be true that" and "What crosses a cut": every graph with up to 5 vertices
count = 0
for n in range(1, 6):
    pairs = list(combinations(range(n), 2))
    for mask in range(2 ** len(pairs)):
        E = [e for i, e in enumerate(pairs) if mask >> i & 1]
        G, m = graph(n, E), len(E)
        degree = dict(G.degree()).values()
        all_cycles = list(cycles(G))
        connected, acyclic = nx.is_connected(G), not all_cycles
        count += 1
        assert sum(degree) == 2 * m and sum(d % 2 for d in degree) % 2 == 0
        if acyclic:
            assert min(degree) <= 1
            assert m == n - nx.number_connected_components(G)
        assert sum([connected, acyclic, m == n - 1]) != 2
        if m >= n:
            assert not acyclic
        if m < n - 1:
            assert not connected
        one_path = all(len(list(nx.all_simple_paths(G, a, b))) == 1 for a, b in pairs)
        assert one_path == (connected and acyclic)
        if one_path:
            for e in set(pairs) - set(E):
                assert len(list(cycles(graph(n, E + [e])))) == 1
        two_colours = any(len(crossing(E, S)) == m for S in cuts(n)) or m == 0
        assert two_colours == all(len(c) % 2 == 0 for c in all_cycles)
        assert connected == all(crossing(E, S) for S in cuts(n))
        for S in cuts(n):
            assert all(len(crossing(c, S)) % 2 == 0 for c in all_cycles)
        for u, v in E:
            on_cycle = any((u, v) in c or (v, u) in c for c in all_cycles)
            rest = graph(n, [e for e in E if e != (u, v)])
            lone = any(crossing(E, S) == [(u, v)] for S in cuts(n))
            assert (not on_cycle) == (not nx.has_path(rest, u, v)) == lone
print(count, "undirected graphs: counting, trees, two sides, cuts")


# ---- "What a non-tree edge tells you"
def bfs(adj, s):
    parent, layer, queue = {s: None}, {s: 0}, deque([s])
    while queue:
        u = queue.popleft()
        for v in adj[u]:
            if v not in parent:
                parent[v], layer[v] = u, layer[u] + 1
                queue.append(v)
    return parent, layer


def dfs(adj):
    """Restarts until all is visited. Gives parents and the state of v when edge (u, v) was looked at."""
    parent, open_, looked = {}, set(), {}

    def visit(u):
        open_.add(u)
        for v in adj[u]:
            looked[u, v] = "new" if v not in parent else "open" if v in open_ else "finished"
            if v not in parent:
                parent[v] = u
                visit(v)
        open_.remove(u)

    for s in adj:
        if s not in parent:
            parent[s] = None
            visit(s)
    return parent, looked


def up(parent, v):
    path = [v]
    while parent[path[-1]] is not None:
        path.append(parent[path[-1]])
    return path


for _ in range(3000):
    n = rng.randint(2, 9)
    G = nx.gnp_random_graph(n, rng.random(), seed=rng.randrange(10**9))
    adj = {u: rng.sample(list(G[u]), len(G[u])) for u in G}
    parent, layer = bfs(adj, 0)
    piece = G.subgraph(parent)
    assert layer == dict(nx.single_source_shortest_path_length(G, 0))
    inside = False
    for u, v in piece.edges:
        assert abs(layer[u] - layer[v]) <= 1
        if layer[u] == layer[v]:
            inside = True
            a, b = up(parent, u), up(parent, v)
            meet = next(x for x in a if x in b)
            assert a.index(meet) + b.index(meet) + 1 == 2 * (layer[u] - layer[meet]) + 1
    assert inside != nx.is_bipartite(piece)
    parent, _ = dfs(adj)
    for u, v in G.edges:
        if u in (parent[v], None) or parent[u] == v:
            continue
        a, b = up(parent, u), up(parent, v)
        assert u in b or v in a
        assert abs(len(a) - len(b)) >= 2

for _ in range(3000):
    n = rng.randint(2, 7)
    D = nx.gnp_random_graph(n, rng.random() * 0.6, seed=rng.randrange(10**9), directed=True)
    adj = {u: rng.sample(list(D[u]), len(D[u])) for u in D}
    _, layer = bfs(adj, 0)
    assert all(layer[v] <= layer[u] + 1 for u, v in D.edges if u in layer)
    parent, looked = dfs(adj)
    acyclic = nx.is_directed_acyclic_graph(D)
    assert ("open" in looked.values()) != acyclic
    for (u, v), state in looked.items():
        assert (state == "open") == (v in up(parent, u))
    # Directed graphs without cycles, and Kahn's algorithm
    waiting = dict(D.in_degree())
    ready, order = [v for v in D if waiting[v] == 0], []
    while ready:
        u = ready.pop()
        order.append(u)
        for v in D[u]:
            waiting[v] -= 1
            if waiting[v] == 0:
                ready.append(v)
    has_order = any(all(p.index(u) < p.index(v) for u, v in D.edges) for p in permutations(range(n))) if n < 6 else acyclic
    assert (len(order) == n) == acyclic == has_order
    if acyclic:
        assert 0 in dict(D.in_degree()).values() and 0 in dict(D.out_degree()).values()
        assert all(order.index(u) < order.index(v) for u, v in D.edges)
    on_cycle = {v for c in nx.strongly_connected_components(D) if len(c) > 1 for v in c}
    after = on_cycle | {w for v in on_cycle for w in nx.descendants(D, v)}
    assert set(range(n)) - set(order) == after
    # Strongly connected components: again on reversed edges, last finished first
    finished, seen = [], set()

    def leave(u, adj, out):
        seen.add(u)
        for v in adj[u]:
            if v not in seen:
                leave(v, adj, out)
        out.append(u)

    for s in D:
        if s not in seen:
            leave(s, adj, finished)
    seen, groups, back = set(), [], {u: list(D.predecessors(u)) for u in D}
    for s in reversed(finished):
        if s not in seen:
            groups.append([])
            leave(s, back, groups[-1])
    assert sorted(map(sorted, groups)) == sorted(map(sorted, nx.strongly_connected_components(D)))
print("search trees, 3,000 undirected and 3,000 directed graphs")

# From one start, directed DFS can miss a cycle: 0 -> 1, and 2 <-> 3 out of reach
assert not nx.is_directed_acyclic_graph(D := graph(4, [(0, 1), (2, 3), (3, 2)], nx.DiGraph))
assert set(nx.descendants(D, 0)) == {1}
# An edge to an earlier BFS layer without a cycle: 0 -> 1 -> 2 -> 3 and 0 -> 3
D = graph(4, [(0, 1), (1, 2), (2, 3), (0, 3)], nx.DiGraph)
layer = bfs(D, 0)[1]
assert layer[3] < layer[2] and nx.is_directed_acyclic_graph(D)


# ---- "I want to": Bellman-Ford's extra round, Prim's loop with distances, the cut behind a flow
def reduced(n, W, s=0):
    """Distances after n - 1 rounds, and whether one more round lowers any."""
    dist = [float("inf")] * n
    dist[s] = 0
    for _ in range(n - 1):
        for (u, v), c in W.items():
            dist[v] = min(dist[v], dist[u] + c)
    return dist, any(dist[u] + c < dist[v] for (u, v), c in W.items())


def prim_with_distances(adj, start=0):
    seen, tree, heap = {}, [], [(0, start, start)]
    while heap:
        d, v, u = heappop(heap)
        if v in seen:
            continue
        seen[v] = d
        if v != start:
            tree.append((u, v))
        for c, w in adj[v]:
            if w not in seen:
                heappush(heap, (d + c, w, v))
    return seen, tree


def in_topological_order(D, W, s=0):
    dist = [float("inf")] * len(D)
    dist[s] = 0
    for u in nx.topological_sort(D):
        for v in D[u]:
            dist[v] = min(dist[v], dist[u] + W[u, v])
    return dist


for _ in range(2000):
    n = rng.randint(2, 6)
    D = nx.gnp_random_graph(n, rng.random(), seed=rng.randrange(10**9), directed=True)
    W = {e: rng.randint(-3, 9) for e in D.edges}
    near = {0} | nx.descendants(D, 0)
    below = [c for c in nx.simple_cycles(D.subgraph(near)) if sum(W[e] for e in zip(c, c[1:] + c[:1])) < 0]
    dist, lower = reduced(n, W)
    assert lower == bool(below)
    if nx.is_directed_acyclic_graph(D):
        assert in_topological_order(D, W) == dist
    if not below:
        for v in near - {0}:
            assert dist[v] == min(sum(W[e] for e in zip(p, p[1:])) for p in nx.all_simple_paths(D, 0, v))
    W = {e: rng.randint(0, 9) for e in D.edges}
    dist, _ = reduced(n, W)
    seen, tree = prim_with_distances([[(W[u, v], v) for v in D[u]] for u in range(n)])
    assert seen == {v: dist[v] for v in near} and {v for _, v in tree} == near - {0}
    # Undirected costs, so one arc each way
    G = nx.Graph()
    G.add_nodes_from(range(n))
    G.add_edges_from((u, v, {"capacity": c}) for (u, v), c in W.items())
    R = nx.algorithms.flow.edmonds_karp(G, 0, n - 1)
    left = nx.Graph.to_directed(graph(n, []))
    left.add_edges_from((u, v) for u, v, d in R.edges(data=True) if d["flow"] < d["capacity"])
    S = {0} | nx.descendants(left, 0)
    price = lambda S: sum(G[u][v]["capacity"] for u, v in crossing(G.edges, S))
    assert price(S) == R.graph["flow_value"] == min(price(S) for S in cuts(n) if 0 in S and n - 1 not in S)
print("2,000 graphs with costs: Bellman-Ford, Dijkstra, cheapest cut")


# ---- "Cheapest way to connect everything"
def cheapest_trees(n, W):
    trees = [t for t in combinations(W, n - 1) if nx.is_tree(graph(n, [(u, v) for _, u, v in t]))]
    least = min(sum(c for c, *_ in t) for t in trees)
    return [set(t) for t in trees if sum(c for c, *_ in t) == least]


def joined(n, W, e, allowed):
    return nx.has_path(graph(n, [(a, b) for d, a, b in W if (d, a, b) != e and allowed(d)]), e[1], e[2])


tried = Counter()
while tried["graphs"] < 2500:
    n = rng.randint(2, 6)
    pairs = list(combinations(range(n), 2))
    E = rng.sample(pairs, rng.randint(n - 1, len(pairs)))
    if not nx.is_connected(graph(n, E)):
        continue
    tried["graphs"] += 1
    ties = tried["graphs"] % 2 == 0
    costs = [rng.randint(-2, 3) for _ in E] if ties else rng.sample(range(-20, 60), len(E))
    W = [(c, u, v) for c, (u, v) in zip(costs, E)]
    best = cheapest_trees(n, W)
    adj = [[] for _ in range(n)]
    for c, u, v in W:
        adj[u].append((c, v))
        adj[v].append((c, u))
    P = {(c, min(u, v), max(u, v)) for c, u, v in prim(adj, rng.randrange(n))}
    assert set(kruskal(n, W)) in best and P in best
    for e in W:
        cheaper = joined(n, W, e, lambda d: d < e[0])
        as_cheap = joined(n, W, e, lambda d: d <= e[0])
        assert any(e in t for t in best) == (not cheaper)
        assert all(e in t for t in best) == (not as_cheap)
    # Cheapest set of edges that connects everything, tree or not
    if len(W) <= 10:
        least = min(sum(c for c, *_ in s) for k in range(n - 1, len(W) + 1) for s in combinations(W, k)
                    if nx.is_connected(graph(n, [(u, v) for _, u, v in s])))
        for T in best:
            assert sum(c for c, *_ in T | {e for e in W if e[0] < 0}) == least
    if not ties:
        assert len(best) == 1
        T = best[0]
        for S in cuts(n):
            assert min(e for e in W if (e[1] in S) != (e[2] in S)) in T
        G = nx.Graph()
        G.add_weighted_edges_from([(u, v, c) for c, u, v in W])
        for c in cycles(G):
            assert max((G[u][v]["weight"], min(u, v), max(u, v)) for u, v in c) not in T
    # The tree path has the cheapest possible dearest edge, with ties as well
    for T in best:
        H, G = nx.Graph(), nx.Graph()
        H.add_weighted_edges_from([(u, v, c) for c, u, v in T])
        G.add_weighted_edges_from([(u, v, c) for c, u, v in W])
        dearest = lambda X, p: max(X[a][b]["weight"] for a, b in zip(p, p[1:]))
        for a, b in combinations(range(n), 2):
            assert dearest(H, nx.shortest_path(H, a, b)) == min(dearest(G, p) for p in nx.all_simple_paths(G, a, b))
print(tried["graphs"], "connected graphs with costs, half of them with ties: spanning trees")

# In pieces: Kruskal gives a forest, Prim the tree of its start
assert kruskal(4, [(1, 0, 1), (2, 2, 3)]) == [(1, 0, 1), (2, 2, 3)]
assert prim([[(1, 1)], [(1, 0)], [(2, 3)], [(2, 2)]]) == [(1, 0, 1)]

# Directed, from r = 0: arrows r-a 2, r-b 3, b-a 0. Taking the cheapest arrow out gives 5, the best is 3
arrows = {(0, 1): 2, (0, 2): 3, (2, 1): 0}
assert sum(c for c, *_ in prim([[(2, 1), (3, 2)], [], [(0, 1)]])) == 5
assert nx.minimum_spanning_arborescence(
    nx.DiGraph([(u, v, {"weight": c}) for (u, v), c in arrows.items()])).size("weight") == 3


# ---- "Union-find"
for _ in range(400):
    n = rng.randint(1, 60)
    sets, G = UnionFind(n), graph(n, [])
    for _ in range(rng.randint(0, 2 * n)):
        x, y = rng.randrange(n), rng.randrange(n)
        apart = not nx.has_path(G, x, y)
        G.add_edge(x, y)
        assert sets.union(x, y) == apart
        for v in range(n):  # heights read without find, which would change them
            r, h = v, 0
            while sets.parent[r] != r:
                r, h = sets.parent[r], h + 1
            assert h <= sets.rank[r] <= log2(n)
    size = Counter(sets.find(v) for v in range(n))
    assert all(size[r] >= 2 ** sets.rank[r] for r in size)
    assert len(size) == nx.number_connected_components(G)
print("union-find: 400 random runs")
