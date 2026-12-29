"""Hopcroft-Karp as printed in the bipartite-graphs note, and a two-coloring by
breadth-first layers. The note prints the shorter two_sides.py instead.

two_color(G): G maps each vertex to a list of neighbors (every edge listed in
both directions). Returns (True, side) or (False, odd_cycle).

hopcroft_karp(adj, n_right): adj[x] lists the right neighbors of left vertex
x. Returns (mate_l, phases, cover): the matching (mate_l[x] is x's partner or
None), the length of the augmenting paths of each phase, and a Konig cover as
(left vertices, right vertices).
"""
from collections import deque


def two_color(G):
    layer, parent = {}, {}
    for s in G:
        if s in layer:
            continue
        layer[s], parent[s] = 0, None
        q = deque([s])
        while q:
            u = q.popleft()
            for v in G[u]:
                if v not in layer:
                    layer[v], parent[v] = layer[u] + 1, u
                    q.append(v)
                elif layer[v] == layer[u]:
                    return False, odd_cycle(parent, u, v)
    return True, {v: layer[v] % 2 for v in G}


def odd_cycle(parent, x, y):
    left, right = [x], [y]
    while left[-1] != right[-1]:  # meet at the LCA z
        left.append(parent[left[-1]])
        right.append(parent[right[-1]])
    return left + right[-2::-1]   # x .. z .. y


def hopcroft_karp(adj, n_right):
    mate_l, mate_r = [None] * len(adj), [None] * n_right
    phases = []
    while True:
        # BFS from every free left vertex; dist counts left layers
        dist = [0 if m is None else None for m in mate_l]
        q = deque(x for x, m in enumerate(mate_l) if m is None)
        reached, found = set(), None
        while q:
            x = q.popleft()
            if found is not None and dist[x] >= found:
                break
            for y in adj[x]:
                reached.add(y)
                w = mate_r[y]
                if w is None:
                    found = found or dist[x] + 1
                elif dist[w] is None:
                    dist[w] = dist[x] + 1
                    q.append(w)
        if found is None:  # no augmenting path: M is maximum
            cover_l = [x for x, d in enumerate(dist) if d is None]
            return mate_l, phases, (cover_l, sorted(reached))
        phases.append(2 * found - 1)

        def dfs(x):  # follow layered edges to a free y at depth `found`
            for y in adj[x]:
                w = mate_r[y]
                if (w is None and dist[x] + 1 == found) or (
                    w is not None and dist[w] == dist[x] + 1 and dfs(w)
                ):
                    mate_l[x], mate_r[y] = y, x
                    return True
            dist[x] = None  # dead end for the rest of the phase
            return False

        for x in range(len(adj)):
            if mate_l[x] is None and dist[x] == 0:
                dfs(x)
