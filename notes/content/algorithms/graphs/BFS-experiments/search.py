"""The searches printed in the note. check_search.py tests them."""
from collections import deque
from math import inf


def bfs(graph, s):
    dist, parent = {s: 0}, {s: None}
    queue = deque([s])
    while queue:
        u = queue.popleft()
        for v in graph[u]:
            if v not in dist:
                dist[v] = dist[u] + 1
                parent[v] = u
                queue.append(v)
    return dist, parent


def shortest_path(parent, target):
    if target not in parent:
        return None  # never reached
    path = []
    while target is not None:
        path.append(target)
        target = parent[target]
    return path[::-1]


def zero_one(graph, s):
    dist = {s: 0}
    queue = deque([s])
    while queue:
        u = queue.popleft()
        for v, w in graph[u]:
            d = dist[u] + w
            if d < dist.get(v, inf):
                dist[v] = d
                if w == 0:
                    queue.appendleft(v)
                else:
                    queue.append(v)
    return dist
