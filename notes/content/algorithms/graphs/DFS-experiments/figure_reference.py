"""Independent reference runs for the DFS figure's tests.

  python3 -I figure_reference.py figure_fixtures.json

Draws random directed and undirected graphs (self loops and, for directed
graphs, antiparallel pairs included), runs the textbook recursive DFS (the
white/grey/black procedure of CLRS) on each, and writes the discovery and finishing times, parents and
edge classes. The figure's iterative model.ts must reproduce them exactly. If
NetworkX is importable, the preorder and postorder it computes with the same
neighbour order are checked against the times here first.
"""

import json
import random
import sys

try:
    import networkx as nx
except ImportError:  # pragma: no cover
    nx = None


def adjacency(n, edges, directed):
    adj = [[] for _ in range(n)]
    for e, (u, v) in enumerate(edges):
        adj[u].append((v, e))
        if not directed and u != v:
            adj[v].append((u, e))
    for lst in adj:
        lst.sort()
    return adj


def clrs_dfs(n, edges, directed):
    adj = adjacency(n, edges, directed)
    color = ["white"] * n
    d = [0] * n
    f = [0] * n
    parent = [-1] * n
    cls = [None] * len(edges)
    time = [0]

    def visit(u):
        time[0] += 1
        d[u] = time[0]
        color[u] = "grey"
        for v, e in adj[u]:
            if cls[e] is not None:
                continue
            if color[v] == "white":
                cls[e] = "tree"
                parent[v] = u
                visit(v)
            elif color[v] == "grey":
                cls[e] = "back"
            elif d[u] < d[v]:
                cls[e] = "forward"
            else:
                cls[e] = "cross"
        color[u] = "black"
        time[0] += 1
        f[u] = time[0]

    for u in range(n):
        if color[u] == "white":
            visit(u)
    return d, f, parent, cls


def check_with_networkx(n, edges, directed, d, f):
    G = nx.DiGraph() if directed else nx.Graph()
    G.add_nodes_from(range(n))
    # NetworkX scans neighbours in insertion order, so insert each vertex's
    # neighbours in increasing order (vertices first, so every node exists)
    for u, nbrs in enumerate(adjacency(n, edges, directed)):
        for v, _ in nbrs:
            if not G.has_edge(u, v):
                G.add_edge(u, v)
    if not directed:
        # an undirected Graph orders G[u] by first insertion of the pair; rebuild
        # the adjacency dicts in sorted order so the scan order matches
        for u in G.adj:
            G._adj[u] = dict(sorted(G._adj[u].items()))
    pre = list(nx.dfs_preorder_nodes(G))
    post = list(nx.dfs_postorder_nodes(G))
    assert pre == sorted(range(n), key=lambda v: d[v]), (n, edges)
    assert post == sorted(range(n), key=lambda v: f[v]), (n, edges)


def main():
    rng = random.Random(20261207)
    cases = []
    for i in range(240):
        directed = i % 3 != 2
        n = rng.randint(1, 10)
        p = rng.choice([0.1, 0.2, 0.35, 0.5])
        edges = []
        for u in range(n):
            for v in range(n) if directed else range(u, n):
                if (u != v and rng.random() < p) or (u == v and rng.random() < 0.05):
                    edges.append([u, v])
        rng.shuffle(edges)
        d, f, parent, cls = clrs_dfs(n, edges, directed)
        if nx is not None:
            check_with_networkx(n, edges, directed, d, f)
        cases.append({"n": n, "directed": directed, "edges": edges, "d": d, "f": f, "parent": parent, "cls": cls})
    with open(sys.argv[1], "w") as fh:
        json.dump({"generator": "figure_reference.py", "networkx_checked": nx is not None, "cases": cases}, fh, separators=(",", ":"))
    print(len(cases), "cases")


if __name__ == "__main__":
    main()
