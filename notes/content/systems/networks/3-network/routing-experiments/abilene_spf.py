"""Link costs for Abilene, and every router's routes by dijkstra.py.

    python3 abilene_spf.py > abilene_spf.json

A link costs the great-circle distance between its two cities, in units of
10 km, rounded. The links are the Topology Zoo's for February 2005; the city
coordinates are the cities' own, as the Zoo file has none.
"""
import json
from math import asin, cos, radians, sin, sqrt
from dijkstra import routes

CITIES = {
    "Seattle": (47.61, -122.33), "Sunnyvale": (37.37, -122.04), "Los Angeles": (34.05, -118.24),
    "Denver": (39.74, -104.99), "Kansas City": (39.10, -94.58), "Houston": (29.76, -95.37),
    "Atlanta": (33.75, -84.39), "Indianapolis": (39.77, -86.16), "Chicago": (41.88, -87.63),
    "Washington": (38.91, -77.04), "New York": (40.71, -74.01),
}
LINKS = [(0, 1), (0, 3), (1, 2), (1, 3), (2, 5), (3, 4), (4, 5), (4, 7), (5, 6), (6, 9), (6, 7), (7, 8), (8, 10), (9, 10)]


def tens_of_km(a, b):
    la, lo, lb, ob = map(radians, (*a, *b))
    h = sin((lb - la) / 2) ** 2 + cos(la) * cos(lb) * sin((ob - lo) / 2) ** 2
    return round(2 * 6371 * asin(sqrt(h)) / 10)


def main():
    names = list(CITIES)
    costs = [tens_of_km(CITIES[names[a]], CITIES[names[b]]) for a, b in LINKS]
    links = {n: {} for n in names}
    for (a, b), c in zip(LINKS, costs):
        links[names[a]][names[b]] = links[names[b]][names[a]] = c
    out = {"costs": costs, "routes": {n: routes(links, n) for n in names}}
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
