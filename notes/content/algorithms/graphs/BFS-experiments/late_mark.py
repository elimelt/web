"""Breadth-first search with its mark in the wrong place."""
from collections import deque


def bfs(graph, s):
    dist = {s: 0}
    seen = set()
    queue = deque([s])
    while queue:
        u = queue.popleft()
        seen.add(u)
        for v in graph[u]:
            if v not in seen:
                dist[v] = dist[u] + 1
                queue.append(v)
    return dist
