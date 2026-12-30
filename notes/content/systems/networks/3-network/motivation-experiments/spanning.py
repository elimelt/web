"""What one spanning tree costs a wide network.

    python3 spanning.py         (a table)
    python3 spanning.py json > spanning.json    (the page's figure is tested on it)

Abilene, a research backbone across the United States, as the Topology Zoo
has it for February 2005: 11 cities, 14 links. Link lengths are great-circle
distances (../routing-experiments has the same map). The tree is the one
802.1D would settle on: every city's shortest way to the root, for each choice
of root, with link length as the cost. That is kinder than the standard, whose
costs know only the speed of a link.
"""
import json
import sys
from itertools import combinations
from math import asin, cos, radians, sin, sqrt

CITIES = {
    "Seattle": (47.61, -122.33), "Sunnyvale": (37.37, -122.04), "Los Angeles": (34.05, -118.24),
    "Denver": (39.74, -104.99), "Kansas City": (39.10, -94.58), "Houston": (29.76, -95.37),
    "Atlanta": (33.75, -84.39), "Indianapolis": (39.77, -86.16), "Chicago": (41.88, -87.63),
    "Washington": (38.91, -77.04), "New York": (40.71, -74.01),
}
NAMES = list(CITIES)
LINKS = [(0, 1), (0, 3), (1, 2), (1, 3), (2, 5), (3, 4), (4, 5), (4, 7), (5, 6), (6, 9), (6, 7), (7, 8), (8, 10), (9, 10)]


def km(a, b):
    la, lo, lb, ob = map(radians, (*CITIES[a], *CITIES[b]))
    h = sin((lb - la) / 2) ** 2 + cos(la) * cos(lb) * sin((ob - lo) / 2) ** 2
    return 2 * 6371 * asin(sqrt(h))


EDGES = {frozenset((NAMES[a], NAMES[b])): km(NAMES[a], NAMES[b]) for a, b in LINKS}


def ways(edges, source):
    """Bellman-Ford: length and previous city of the shortest way from source."""
    best = {source: (0, None)}
    for _ in NAMES:
        for e, length in edges.items():
            for a, b in (tuple(e), tuple(e)[::-1]):
                if a in best and best[a][0] + length < best.get(b, (1e9,))[0]:
                    best[b] = best[a][0] + length, a
    return best


def path(best, to):
    out = [to]
    while best[to][1]:
        to = best[to][1]
        out.append(to)
    return out[::-1]


def tree(root):
    best = ways(EDGES, root)
    return {frozenset((c, best[c][1])): EDGES[frozenset((c, best[c][1]))] for c in NAMES if c != root}


def report(root):
    t = tree(root)
    dark = [e for e in EDGES if e not in t]
    detours = []
    for a, b in combinations(NAMES, 2):
        way = ways(t, a)
        detours.append((way[b][0] / ways(EDGES, a)[b][0], round(way[b][0]), a, b, path(way, b)))
    longer = sum(d[0] > 1.0001 for d in detours)
    return dark, longer, [d for d in sorted(detours, reverse=True) if frozenset(d[2:4]) in EDGES][:4]


if __name__ == "__main__":
    if sys.argv[1:] == ["json"]:
        print(json.dumps({r: {"dark": [sorted(e) for e in report(r)[0]], "longer": report(r)[1], "worst": report(r)[2][0][1:]} for r in NAMES}))
        sys.exit()
    for root in NAMES:
        dark, longer, worst = report(root)
        print(f"root {root}: {len(dark)} of {len(EDGES)} links dark {[' - '.join(sorted(e)) for e in dark]}, {longer} of 55 pairs go further")
        for ratio, length, a, b, p in worst:
            print(f"    {a} - {b}: {round(EDGES[frozenset((a, b))])} km becomes {length} km, by {', '.join(p[1:-1])}")
