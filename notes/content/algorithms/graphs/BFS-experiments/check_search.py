"""Checks the printed searches and every count the note gives for them.

    python3 check_search.py        # needs networkx; about ten seconds
"""
import collections
import json
import random
from math import comb

import networkx as nx

import late_mark
import search


class CountingQueue(collections.deque):
    """A deque that records what leaves it, and how long it gets."""
    log, peak = [], 0

    def popleft(self):
        CountingQueue.peak = max(CountingQueue.peak, len(self))
        u = super().popleft()
        CountingQueue.log.append(u)
        return u


def run(module, function, *args):
    module.deque = CountingQueue
    CountingQueue.log, CountingQueue.peak = [], 0
    out = function(*args)
    module.deque = collections.deque
    return out, collections.Counter(CountingQueue.log), CountingQueue.peak


def skip_repeats(graph, s):
    """Late mark, but a vertex that leaves the queue a second time is dropped."""
    dist, seen, queue, left = {s: 0}, set(), collections.deque([s]), collections.Counter()
    while queue:
        u = queue.popleft()
        left[u] += 1
        if u in seen:
            continue
        seen.add(u)
        for v in graph[u]:
            if v not in seen:
                dist[v] = dist[u] + 1
                queue.append(v)
    return dist, left


def moved_line(graph, s, seen):
    """The line moved to where a vertex joins; `seen` is what is marked at the start."""
    dist, queue = {s: 0}, collections.deque([s])
    while queue:
        u = queue.popleft()
        for v in graph[u]:
            if v not in seen:
                seen.add(v)
                dist[v] = dist[u] + 1
                queue.append(v)
    return dist


def paths(G, s):
    """The number of shortest paths from s to each vertex, layer by layer."""
    d = nx.single_source_shortest_path_length(G, s)
    n = {s: 1}
    for v in sorted(d, key=d.get):
        if v != s:
            n[v] = sum(n[u] for u in G[v] if d[u] == d[v] - 1)
    return n


def grids():
    fixtures = {}
    for n in (6, 10):
        G = nx.grid_2d_graph(n, n)
        true = nx.single_source_shortest_path_length(G, (0, 0))
        dist, visits, peak = run(late_mark, late_mark.bfs, G, (0, 0))
        assert dist == true
        assert all(visits[i, j] == comb(i + j, i) for i, j in G)
        (dist, _), once, short = run(search, search.bfs, G, (0, 0))
        assert dist == true and set(once.values()) == {1}
        dist, skip = skip_repeats(G, (0, 0))
        assert dist == true
        assert moved_line(G, (0, 0), {(0, 0)}) == true
        assert moved_line(G, (0, 0), set()) == {**true, (0, 0): 2}
        print(f"{n} x {n} grid: corner {visits[n-1, n-1]:,}, {visits.total():,} visits, queue up to {peak:,}; "
              f"early mark {once.total()} visits, queue up to {short}; "
              f"skipping repeats {skip.total()} leave the queue, {max(skip.values())} at most for one cell")
        print("  the line moved, with nothing marked at the start: the start gets distance 2, the rest is right")
        if n == 6:
            fixtures = {k: [[c[i, j] for j in range(n)] for i in range(n)]
                        for k, c in (("late", visits), ("joining", once), ("skip", skip))}
            fixtures["peak"] = {"late": peak, "joining": short}
    return fixtures


def random_graphs():
    even = odd = wrong = skip_wrong = 0
    for seed in range(400):
        rng = random.Random(seed)
        G = nx.gnp_random_graph(rng.randint(3, 9), 0.35, seed=seed)
        if not nx.is_connected(G):
            continue
        true = nx.single_source_shortest_path_length(G, 0)
        (dist, parent), _, _ = run(search, search.bfs, G, 0)
        assert dist == true
        for v in G:
            p = search.shortest_path(parent, v)
            assert len(p) - 1 == true[v] and nx.is_path(G, p)
        assert all(abs(dist[x] - dist[y]) <= 1 for x, y in G.edges)
        late, visits, _ = run(late_mark, late_mark.bfs, G, 0)
        skip, _ = skip_repeats(G, 0)
        if nx.is_bipartite(G):
            even += 1
            assert late == true and skip == true and visits == paths(G, 0)
        else:
            odd += 1
            wrong += late != true
            skip_wrong += skip != true
    print(f"late mark: right on all {even} connected graphs without an odd cycle, "
          f"wrong on {wrong} of {odd} with one; skipping repeats: wrong on {skip_wrong}")
    triangle = {"s": "ab", "a": "sb", "b": "sa"}
    print("triangle: late mark", late_mark.bfs(triangle, "s"), "skipping repeats", skip_repeats(triangle, "s")[0],
          "early mark", search.bfs(triangle, "s")[0])


def directed():
    back = 0
    for seed in range(300):
        G = nx.gnp_random_graph(8, 0.25, seed=seed, directed=True)
        dist, _ = search.bfs(G, 0)
        assert dist == nx.single_source_shortest_path_length(G, 0)
        for x, y in G.edges:
            if x in dist:
                assert dist[y] <= dist[x] + 1
                back = max(back, dist[x] - dist[y])
    print(f"directed: no arrow climbs more than 1 layer, one goes back {back}")


def weights():
    triangle = {"s": {"a": 5, "b": 1}, "a": {"s": 5, "b": 1}, "b": {"s": 1, "a": 1}}
    lists = {u: list(vs.items()) for u, vs in triangle.items()}
    G = nx.Graph((u, v, {"weight": w}) for u in lists for v, w in lists[u])
    first, queue = {"s": 0}, collections.deque("s")
    while queue:
        u = queue.popleft()
        for v, w in lists[u]:
            if v not in first:
                first[v] = first[u] + w
                queue.append(v)
    print("weights: first arrival", first, "true", dict(nx.single_source_dijkstra_path_length(G, "s")))
    most = 0
    for seed in range(1000):
        rng = random.Random(seed)
        H = nx.gnp_random_graph(12, 0.3, seed=seed)
        for x, y in H.edges:
            H[x][y]["weight"] = rng.randint(0, 1)
        lists = {u: [(v, H[u][v]["weight"]) for v in H[u]] for u in H}
        dist, visits, _ = run(search, search.zero_one, lists, 0)
        assert dist == nx.single_source_dijkstra_path_length(H, 0)
        most = max(most, *visits.values())
    print(f"weights 0 and 1: right on 1,000 random graphs, no vertex left the queue more than {most} times")


if __name__ == "__main__":
    fixtures = grids()
    random_graphs()
    directed()
    weights()
    import sys
    if len(sys.argv) > 1:
        json.dump(fixtures, open(sys.argv[1], "w"), separators=(",", ":"))
