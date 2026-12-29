"""Flits on every link of a mesh when each tile reads one line.

The page prints the two functions below. mesh_checks.py tests
them and prints every link count that the page quotes.
"""
from collections import Counter

TILES = [(x, y) for y in range(8) for x in range(8)]


def straight(a, b):
    links = []
    while a != b:
        dx = (b[0] > a[0]) - (b[0] < a[0])
        dy = (b[1] > a[1]) - (b[1] < a[1])
        step = (a[0] + dx, a[1] + dy)
        links.append((a, step))
        a = step
    return links


def route(a, b, x_first=True):
    bend = (b[0], a[1]) if x_first else (a[0], b[1])
    return straight(a, bend) + straight(bend, b)


def flits(controllers, turned=False, out=1, back=5):
    load = Counter()
    for tile in TILES:
        for c in controllers:
            for link in route(tile, c):
                load[link] += out / len(controllers)
            for link in route(c, tile, not turned):
                load[link] += back / len(controllers)
    return load


if __name__ == "__main__":
    top_row = [(x, 0) for x in range(8)]
    print(flits(top_row).most_common(3))
