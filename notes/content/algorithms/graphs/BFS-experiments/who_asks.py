"""Edge checks per layer for the flights figure, asked from either side.

    curl -O https://raw.githubusercontent.com/jpatokal/openflights/2e38b7b/data/routes.dat
    python3 graphs.py flights routes.dat flights.json
    python3 who_asks.py flights.json routes.dat data.json

Every total is counted twice: from the layers alone (bfs.level_costs) and by
running a search that uses the chosen side in each layer.
"""
import csv
import json
import statistics
import sys

from bfs import bfs, direction_choices, level_costs

STARTS = {"HNL": "Honolulu", "SYD": "Sydney", "SEA": "Seattle", "FRA": "Frankfurt"}


def search(adj, s, sides):
    """Runs the search with the given sides; returns distances and checks made."""
    dist, checks = [-1] * len(adj), 0
    dist[s] = 0
    for layer, side in enumerate(sides):
        for v in range(len(adj)):
            if side == "td" and dist[v] == layer:
                for w in adj[v]:
                    checks += 1
                    if dist[w] < 0:
                        dist[w] = layer + 1
            elif side == "bu" and dist[v] < 0:
                for w in adj[v]:
                    checks += 1
                    if dist[w] == layer:
                        dist[v] = layer + 1
                        break
    return dist, checks


def totals(adj, s):
    dist, _ = bfs(adj, s)
    layers = level_costs(adj, dist)
    rule = direction_choices(layers, len(adj))
    best = ["td" if l["td"] <= l["bu"] else "bu" for l in layers]
    careful = ["bu" if l["td"] > l["m_u"] else "td" for l in layers]
    cost = lambda sides: sum(l[x] for l, x in zip(layers, sides))
    return dist, layers, rule, careful, best, cost


def main():
    g = json.load(open(sys.argv[1]))
    adj, names, n = g["adj"], g["names"], g["n"]

    flown = {(r[2], r[4]) for r in csv.reader(open(sys.argv[2], encoding="utf-8")) if r[2] != r[4]}
    pairs = {frozenset(p) for p in flown}
    print(f"{len(pairs):,} pairs of airports, {sum((b, a) not in flown for a, b in flown)} flown one way only; "
          f"largest component {n:,} airports, {g['m']:,} pairs, {2 * g['m']:,} list entries")

    out = {}
    for code, city in STARTS.items():
        s = names.index(code)
        dist, layers, rule, careful, best, cost = totals(adj, s)
        for sides in (["td"] * len(layers), ["bu"] * len(layers), rule, careful, best):
            assert search(adj, s, sides) == (dist, cost(sides))
        unreached, rows = n, []
        for l, r in zip(layers, rule):
            unreached -= l["n_f"]
            rows.append([l["n_f"], unreached, l["m_u"], l["td"], l["bu"], int(r == "bu")])
        out[code] = {"city": city, "rows": rows}
        print(f"{city}: reached ask {cost(['td'] * len(layers)):,}, unreached ask {cost(['bu'] * len(layers)):,}, "
              f"published rule {cost(rule):,}, careful {cost(careful):,}, best {cost(best):,}")
        if code == "HNL":
            third = sum(l["m_f"] for l in layers[4:])
            finders = layers[2]["next"]
            print(f"  layer 2 from Honolulu: {finders:,} find a neighbor in {(layers[2]['bu'] - third) / finders:.2f} "
                  f"checks each, {rows[2][1] - finders} read {third:,} entries for nothing")
    if len(sys.argv) > 3:
        json.dump(out, open(sys.argv[3], "w"), separators=(",", ":"))

    rows = []
    for s in range(n):
        _, _, rule, careful, best, cost = totals(adj, s)
        rows.append((cost(rule) / cost(best), cost(rule), cost(best), names[s], cost(careful)))
    h = next(r for r in rows if r[3] == "HNL")
    print(f"all {n:,} starts: rule / best has median {statistics.median(r[0] for r in rows):.2f}; "
          f"{sum(r[0] >= h[0] for r in rows) / n:.1%} do as badly as Honolulu ({h[0]:.2f}) or worse; "
          f"mean published {statistics.mean(r[1] for r in rows):,.0f}, careful {statistics.mean(r[4] for r in rows):,.0f}, "
          f"best {statistics.mean(r[2] for r in rows):,.0f}")


if __name__ == "__main__":
    main()
