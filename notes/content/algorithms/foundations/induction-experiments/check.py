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
    assert 7 not in ok and all(n in ok for n in range(8, 100))


def ell(row, col, side, out):
    """Pieces that fill an L of three blocks of this side; out is the block left out of the 2 by 2."""
    blocks = [(i >> 1, i % 2) for i in range(4) if i != out]
    if side == 1:
        return [{(row + r, col + c) for r, c in blocks}]
    # Four L's of half the size: one in the outer corner of each block, one across the middle.
    h = side // 2
    pieces = ell(row + h, col + h, h, out)
    for r, c in blocks:
        inner = 2 * (1 - r) + (1 - c)
        pieces += ell(row + r * side, col + c * side, h, inner)
    return pieces


def middle_alone(k, hole):
    """Cover a board of side 2**k with a middle square missing, calling only boards with a
    middle square missing: the central board, and a ring of four L's around it."""
    side = 2**k
    if k == 1:
        return [{(r, c) for r in range(2) for c in range(2)} - {hole}]
    b = side // 4
    inner = middle_alone(k - 1, (hole[0] - b, hole[1] - b))
    pieces = [{(r + b, c + b) for r, c in p} for p in inner]
    for i in range(4):
        pieces += ell((i >> 1) * 2 * b, (i % 2) * 2 * b, b, 3 - i)
    return pieces


def another_cut():
    for k in range(1, 8):
        side = 2**k
        for hole in product((side // 2 - 1, side // 2), repeat=2):
            pieces = middle_alone(k, hole)
            covered = [c for p in pieces for c in p]
            assert len(covered) == len(set(covered)) == side * side - 1
            assert set(covered) | {hole} == set(product(range(side), repeat=2))
            for p in pieces:
                rows, cols = {r for r, _ in p}, {c for _, c in p}
                assert len(p) == 3 and len(rows) == len(cols) == 2
                assert max(rows) - min(rows) == max(cols) - min(cols) == 1
    print("middle square missing, central board and ring: covered up to side 128")


def halves():
    for n in range(2, 1000):
        assert 1 <= n // 2 <= n - n // 2 <= n - 1


if __name__ == "__main__":
    no_lonely_vertex()
    pigeonhole()
    sums()
    threes_and_fives()
    another_cut()
    halves()
    print("all checks passed")
