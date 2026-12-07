"""Layer sizes, eccentricities and top-down against direction-optimizing edge
checks on the graphs written by graphs.py.

    python3 -I measure.py DATA_DIR results.json SOURCES SEED

Every vertex of a graph with at most SOURCES vertices is used as a source;
larger graphs use SOURCES sources drawn uniformly with random.Random(SEED).
Distances are checked against NetworkX on 5 sources per graph, and the
per-level accounting against a run of direction_optimizing() on 10 sources.
"""
import json
import os
import random
import statistics
import sys
import time

import networkx as nx

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bfs import bfs, direction_choices, direction_optimizing, level_costs  # noqa: E402

GRAPHS = [("flights", "OpenFlights airports"), ("github", "GitHub developers"),
          ("facebook", "Facebook pages"), ("commits", "CPython commits")]
PROFILE = {"flights": "SEA"}  # named source for the per-level profile; others use sources[0]


def q(xs, p):
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(p * (len(xs) - 1) + 0.5))]


def main():
    data, out_path, k, seed = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
    results = {}
    for key, label in GRAPHS:
        g = json.load(open(os.path.join(data, f"{key}.json")))
        adj, n, m = g["adj"], g["n"], g["m"]
        G = nx.Graph()
        G.add_nodes_from(range(n))
        G.add_edges_from((u, v) for u in range(n) for v in adj[u] if u < v)
        t0 = time.time()
        diameter = nx.diameter(G, usebounds=True)
        t_bounds = time.time() - t0
        sources = list(range(n)) if n <= k else random.Random(seed).sample(range(n), k)
        if key in PROFILE:
            named = g["names"].index(PROFILE[key])
            if named in sources:
                sources.remove(named)
            sources.insert(0, named)
        rows = []
        for i, s in enumerate(sources):
            dist, parent = bfs(adj, s)
            if i < 5:
                ref = nx.single_source_shortest_path_length(G, s)
                assert all(dist[v] == ref[v] for v in range(n)), "distance mismatch"
                for v in range(n):  # parent pointers are tree edges one level up
                    assert v == s or (parent[v] in adj[v] and dist[parent[v]] == dist[v] - 1)
                for u in range(n):  # non-tree edges join equal or adjacent layers
                    assert all(abs(dist[u] - dist[v]) <= 1 for v in adj[u])
            lv = level_costs(adj, dist)
            ch = direction_choices(lv, n)
            td = sum(l["td"] for l in lv)
            do = sum(l["td"] if c == "td" else l["bu"] for l, c in zip(lv, ch))
            best = sum(min(l["td"], l["bu"]) for l in lv)
            if i < 10:
                d2, _, checks, dirs = direction_optimizing(adj, s)
                assert d2 == dist and checks == do and dirs == ch, "accounting mismatch"
            sizes = [l["n_f"] for l in lv]
            rows.append({"source": g["names"][s], "ecc": len(lv) - 1, "td": td, "do": do, "best": best,
                         "bu_levels": ch.count("bu"), "max_layer": max(sizes),
                         "max_layer_at": sizes.index(max(sizes))})
            if i == 0:  # keep at most 20 levels of the profile in the JSON
                profile = {"source": g["names"][s], "levels": lv[:20], "dirs": ch[:20], "levels_total": len(lv)}
        ecc = [r["ecc"] for r in rows]
        ratio = [r["do"] / r["td"] for r in rows]
        bratio = [r["best"] / r["td"] for r in rows]
        frac = [r["max_layer"] / n for r in rows]
        hist = {}
        for e in ecc:
            hist[e] = hist.get(e, 0) + 1
        summary = {
            "label": label, "full": g["full"], "n": n, "m": m, "diameter": diameter,
            "bounds_seconds": round(t_bounds, 2), "sources": len(rows),
            "ecc_hist": dict(sorted(hist.items())),
            "ecc_median": statistics.median(ecc),
            "max_layer_frac": [q(frac, 0), statistics.median(frac), q(frac, 1)],
            "do_over_td": [q(ratio, 0), q(ratio, 0.1), statistics.median(ratio), q(ratio, 0.9), q(ratio, 1)],
            "best_over_td": [q(bratio, 0), statistics.median(bratio), q(bratio, 1)],
            "bu_levels": [q([r["bu_levels"] for r in rows], 0), statistics.median([r["bu_levels"] for r in rows]),
                          q([r["bu_levels"] for r in rows], 1)],
            "profile": profile,
        }
        results[key] = summary
        print(f"{label}: n={n} m={m} (full n={g['full']['n']} m={g['full']['m']} comps={g['full']['components']}) "
              f"diameter={diameter} [{t_bounds:.1f}s]")
        print(f"  sources={len(rows)} ecc median={summary['ecc_median']} hist={summary['ecc_hist'] if len(hist) < 25 else '(%d values, %d..%d)' % (len(hist), min(ecc), max(ecc))}")
        print(f"  largest layer / n: min={frac and q(frac,0):.3f} median={statistics.median(frac):.3f} max={q(frac,1):.3f}")
        print("  DO/TD edge checks: min={:.4f} p10={:.4f} median={:.4f} p90={:.4f} max={:.4f}".format(*summary["do_over_td"]))
        print("  per-level min/TD:  min={:.4f} median={:.4f} max={:.4f}".format(*summary["best_over_td"]))
        print("  bottom-up levels: min={} median={} max={}".format(*summary["bu_levels"]))
        print(f"  profile from {profile['source']}:")
        for i, (l, c) in enumerate(zip(profile["levels"], profile["dirs"])):
            if i < 14:
                print(f"    level {i:>3} n_f={l['n_f']:>7} TD={l['td']:>8} BU={l['bu']:>8} m_u={l['m_u']:>8} -> {c}")
        sys.stdout.flush()
    with open(out_path, "w") as fh:
        json.dump(results, fh, indent=1)


if __name__ == "__main__":
    main()
