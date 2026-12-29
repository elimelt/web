"""The code printed on the graph cheatsheet. check.py tests it."""


def kruskal(n, edges):
    # edges: (cost, u, v)
    # vertices: 0 to n - 1
    sets = UnionFind(n)
    return [e for e in sorted(edges)
            if sets.union(e[1], e[2])]


from heapq import heappop, heappush

def prim(adj, start=0):
    # adj[u]: (cost, v) pairs
    seen, tree = set(), []
    heap = [(0, start, start)]
    while heap:
        c, v, u = heappop(heap)
        if v in seen:
            continue
        seen.add(v)
        if v != start:
            tree.append((c, u, v))
        for c, w in adj[v]:
            if w not in seen:
                heappush(heap, (c, w, v))
    return tree


class UnionFind:
    def __init__(self, n):
        self.parent = list(range(n))
        self.rank = [0] * n

    def find(self, x):
        p = self.parent
        while p[x] != x:
            p[x] = p[p[x]]  # halve
            x = p[x]
        return x

    def union(self, x, y):
        a, b = self.find(x), self.find(y)
        if a == b:
            return False  # same set
        if self.rank[a] < self.rank[b]:
            a, b = b, a
        self.parent[b] = a
        if self.rank[a] == self.rank[b]:
            self.rank[a] += 1
        return True
