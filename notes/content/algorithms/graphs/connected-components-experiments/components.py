"""Connected components, by search and by union-find.

The page prints both from this file; test_components.py checks them.
"""
from collections import deque


def label(adj):
    name = [None] * len(adj)
    for start in range(len(adj)):
        if name[start] is not None:
            continue
        name[start] = start
        queue = deque([start])
        while queue:
            u = queue.popleft()
            for v in adj[u]:
                if name[v] is None:
                    name[v] = start
                    queue.append(v)
    return name


class Components:
    def __init__(self, n):
        self.parent = list(range(n))
        self.size = [1] * n

    def find(self, x):
        while self.parent[x] != x:
            x = self.parent[x]
        return x

    def join(self, u, v):
        a, b = self.find(u), self.find(v)
        if a == b:
            return False
        if self.size[a] > self.size[b]:
            a, b = b, a
        self.parent[a] = b
        self.size[b] += self.size[a]
        return True
