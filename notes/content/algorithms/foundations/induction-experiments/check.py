"""Checks behind the induction note. Needs networkx. python3 check.py, a few seconds."""

from itertools import combinations, product

import networkx as nx

from crowded import crowded, crowded_wide


def no_lonely_vertex():
    """Labelled graphs with an edge at every vertex: how many are connected,
    and can every connected one be reached by adding a vertex to a connected one?"""
    for n in range(2, 7):
        pairs = list(combinations(range(n), 2))
        total = connected = 0
        for mask in range(1 << len(pairs)):
            g = nx.empty_graph(n)
            g.add_edges_from(p for i, p in enumerate(pairs) if mask >> i & 1)
            if min(d for _, d in g.degree()) == 0:
                continue
            total += 1
            if nx.is_connected(g):
                connected += 1
                assert n == 2 or any(nx.is_connected(g.subgraph(set(g) - {v})) for v in g)
        print(f"{n} vertices: {total} graphs, {total - connected} not connected")


def without_discard(bins):
    """crowded() with the lines that throw away a ball deleted."""
    return 0 if bins[0] >= 2 else 1 + without_discard(bins[1:])


def pigeonhole(most=6):
    exact = wide = 0
    for n in range(1, most + 1):
        for bins in product(range(n + 2), repeat=n):
            if sum(bins) == n + 1:
                exact += 1
                assert bins[crowded(list(bins))] >= 2
                assert bins[without_discard(bins)] >= 2
            if sum(bins) > n:
                wide += 1
                assert bins[crowded_wide(bins)] >= 2
    print(f"crowded: {exact} placements, crowded_wide: {wide}")


def sums():
    for n in range(2, 200):
        assert (n - 1) * n // 2 + n == n * (n + 1) // 2 == sum(range(n + 1))
        assert (n - 1) * n // 2 + 7 + n == n * (n + 1) // 2 + 7


def threes_and_fives():
    ok = {3 * a + 5 * b for a in range(40) for b in range(40)}
    assert 6 in ok and 7 not in ok and all(n in ok for n in range(8, 100))


def halves():
    for n in range(2, 1000):
        assert 1 <= n // 2 <= n - n // 2 <= n - 1


if __name__ == "__main__":
    no_lonely_vertex()
    pigeonhole()
    sums()
    threes_and_fives()
    halves()
    print("all checks passed")
