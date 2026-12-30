"""Split the points of a graph in two so that many lines cross."""


def split(neighbors):
    side = {}
    for v in neighbors:
        placed = [side[u] for u in neighbors[v] if u in side]
        # Join the side where fewer neighbors are.
        side[v] = 0 if placed.count(0) <= placed.count(1) else 1
    return side


def crossing(neighbors, side):
    ends = sum(side[u] != side[v]
               for v in neighbors for u in neighbors[v])
    return ends // 2
