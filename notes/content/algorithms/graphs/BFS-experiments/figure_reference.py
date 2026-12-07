"""Reference outputs for the BfsLayers figure's tests.

    python3 -I figure_reference.py figure_fixtures.json

Draws 150 connected random graphs (a random spanning tree plus extra edges),
runs the queue BFS and the per-level accounting of bfs.py on each, checks the
distances against NetworkX, and writes the graph with dist, parent, and each
level's top-down checks, bottom-up checks and Beamer-rule direction.
"""
import json
import os
import random
import sys

import networkx as nx

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bfs import bfs, direction_choices, level_costs  # noqa: E402


def main():
    rng = random.Random(20261207)
    cases = []
    for _ in range(150):
        n = rng.randint(2, 30)
        p = rng.choice([0.05, 0.12, 0.25, 0.5])
        edges = set()
        for v in range(1, n):
            u = rng.randrange(v)
            edges.add((u, v))
        for u in range(n):
            for v in range(u + 1, n):
                if rng.random() < p:
                    edges.add((u, v))
        edges = sorted(edges)
        rng.shuffle(edges)
        source = rng.randrange(n)
        adj = [[] for _ in range(n)]
        for u, v in edges:
            adj[u].append(v)
            adj[v].append(u)
        adj = [sorted(a) for a in adj]
        dist, parent = bfs(adj, source)
        G = nx.Graph(edges)
        G.add_nodes_from(range(n))
        ref = nx.single_source_shortest_path_length(G, source)
        assert all(dist[v] == ref[v] for v in range(n))
        lv = level_costs(adj, dist)
        dirs = direction_choices(lv, n)
        cases.append({"n": n, "edges": edges, "source": source, "dist": dist, "parent": parent,
                      "bipartite": nx.is_bipartite(G),
                      "levels": [[l["td"], l["bu"], d] for l, d in zip(lv, dirs)]})
    with open(sys.argv[1], "w") as fh:
        json.dump(cases, fh, separators=(",", ":"))
    print(f"wrote {len(cases)} cases")


if __name__ == "__main__":
    main()
