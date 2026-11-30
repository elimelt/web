"""Load an Internet Topology Zoo GraphML file as a simple undirected graph.

Multi-edges are collapsed, self-loops dropped, and only the largest connected
component is kept. Node ids are renumbered 0..n-1 in file order.
"""
import xml.etree.ElementTree as ET
from collections import deque

NS = {"g": "http://graphml.graphdrawing.org/xmlns"}
ZOO_URL = "https://raw.githubusercontent.com/sk2/topologyzoo/master/sources/{}.graphml"


def load(path):
    root = ET.parse(path).getroot()
    graph = root.find("g:graph", NS)
    ids = [n.get("id") for n in graph.findall("g:node", NS)]
    index = {v: i for i, v in enumerate(ids)}
    adj = [set() for _ in ids]
    for e in graph.findall("g:edge", NS):
        u, v = index[e.get("source")], index[e.get("target")]
        if u != v:
            adj[u].add(v)
            adj[v].add(u)
    # largest connected component
    seen = [False] * len(ids)
    best = []
    for s in range(len(ids)):
        if seen[s]:
            continue
        comp, q = [s], deque([s])
        seen[s] = True
        while q:
            u = q.popleft()
            for w in adj[u]:
                if not seen[w]:
                    seen[w] = True
                    comp.append(w)
                    q.append(w)
        if len(comp) > len(best):
            best = comp
    best.sort()
    ren = {v: i for i, v in enumerate(best)}
    return [sorted(ren[w] for w in adj[v]) for v in best]


def edges(adj):
    return [(u, v) for u in range(len(adj)) for v in adj[u] if u < v]


def bfs(adj, s, skip=None):
    """Hop distances from s; `skip` is an edge (u, v) treated as removed."""
    dist = [None] * len(adj)
    dist[s] = 0
    q = deque([s])
    while q:
        u = q.popleft()
        for w in adj[u]:
            if skip and {u, w} == set(skip):
                continue
            if dist[w] is None:
                dist[w] = dist[u] + 1
                q.append(w)
    return dist
