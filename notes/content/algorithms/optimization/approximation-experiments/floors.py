"""Every number on the page that isn't quoted from a paper: how small a cover
is, and how large a floor can be proved without knowing the optimum.

    python3 floors.py > floors.json      # a few seconds; scipy, numpy, networkx

It uses the exact solvers and the greedy rules of approx.py.
"""

import json
import sys
from collections import Counter
from fractions import Fraction
from itertools import combinations
from math import comb
from random import Random

import networkx as nx
import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp
from scipy.sparse import csr_matrix

import approx

FLORENCE = nx.Graph(nx.florentine_families_graph().edges())
NETWORKS = {
    "Florentine families": FLORENCE,
    "Karate club": nx.Graph(nx.karate_club_graph().edges()),
    "Davis women and events": nx.Graph(nx.davis_southern_women_graph().edges()),
    "Les Misérables": nx.Graph(nx.les_miserables_graph().edges()),
}


def optimal_covers(g):
    """All smallest covers, by trying every set of families, smallest first."""
    for k in range(len(g) + 1):
        found = [c for c in combinations(sorted(g), k) if approx.is_cover(g, set(c))]
        if found:
            return k, found


def maximal_matchings(g):
    """All of them: some marriage that touches the first free one must be in."""
    seen = set()

    def grow(taken, free):
        if not free:
            seen.add(frozenset(taken))
            return
        for e in [e for e in free if set(e) & set(free[0])]:
            grow([*taken, e], [f for f in free if not set(e) & set(f)])

    grow([], [tuple(sorted(e)) for e in sorted(g.edges())])
    return seen


def clique_floor(g):
    """Disjoint cliques, a clique of k counting k - 1, chosen by integer program."""
    cliques = [c for c in nx.enumerate_all_cliques(g) if len(c) > 1]
    index = {v: i for i, v in enumerate(g)}
    rows = [index[v] for c in cliques for v in c]
    cols = [j for j, c in enumerate(cliques) for _ in c]
    a = csr_matrix((np.ones(len(rows)), (rows, cols)), shape=(len(g), len(cliques)))
    worth = np.array([1.0 - len(c) for c in cliques])
    s = milp(worth, constraints=LinearConstraint(a, -np.inf, 1), integrality=np.ones(len(cliques)), bounds=Bounds(0, 1))
    chosen = [sorted(map(str, cliques[j])) for j in np.flatnonzero(s.x > 0.5)]
    assert len({v for c in chosen for v in c}) == sum(map(len, chosen))
    return sum(len(c) - 1 for c in chosen), sorted(chosen, key=len, reverse=True)


def quick_groups(g, rng=None):
    """One pass, fewest ties first: join the first group where this vertex is
    tied to everybody, or start one. Ties go by name, or at random with rng."""
    order = sorted(g)
    if rng:
        rng.shuffle(order)
    groups = []
    for v in sorted(order, key=g.degree):
        fits = [c for c in groups if all(g.has_edge(v, u) for u in c)]
        if fits:
            fits[0].append(v)
        else:
            groups.append([v])
    assert all(g.has_edge(a, b) for c in groups for a, b in combinations(c, 2))
    assert sorted(v for c in groups for v in c) == sorted(g)
    return groups


def two_rows(m):
    """Greedy's prices on the two rows, and the floor they prove."""
    n, sets, names = approx.two_rows(m)
    left, price, picks = set(range(n)), {}, []
    while left:
        j = max(range(len(sets)), key=lambda j: len(sets[j] & left))
        new = sets[j] & left
        assert sum(len(s & left) == len(new) for s in sets) == 1, "no ties"
        price.update({e: Fraction(1, len(new)) for e in new})
        picks.append([names[j], len(new)])
        left -= new
    most = max(sum(price[e] for e in s) for s in sets)
    return {"m": m, "elements": n, "opt": round(approx.sc_exact(n, sets)), "picks": picks, "largest_total": str(most), "floor": str(sum(price.values()) / most)}


def main():
    k, covers = optimal_covers(FLORENCE)
    runs = maximal_matchings(FLORENCE)
    out = {
        "florence": {
            "opt": k,
            "optimal_covers": len(covers),
            "sets_one_smaller": comb(len(FLORENCE), k - 1),
            "both_ends_runs": dict(sorted(Counter(map(len, runs)).items())),
            "shortest_runs": [sorted(r) for r in runs if len(r) == 4],
        },
        "networks": {},
        "k33_run_sizes": sorted({len(r) for r in maximal_matchings(nx.complete_bipartite_graph(3, 3))}),
        "trap": {},
        "two_rows": [two_rows(m) for m in (3, 4, 5, 10)],
    }
    for name, g in NETWORKS.items():
        both = [approx.vc_matching(g, Random(s))[0] for s in range(200)]
        floor, groups = clique_floor(g)
        # A group of k needs k - 1 picks, so the floor is vertices less groups.
        quick = [len(g) - len(quick_groups(g, Random(s))) for s in range(200)]
        assert max(quick) <= floor
        out["networks"][name] = {
            "vertices": len(g),
            "edges": g.number_of_edges(),
            "opt": approx.vc_exact(g),
            "both_ends": {"mean": round(float(np.mean(both)), 1), "min": min(both), "max": max(both)},
            "busiest_first": dict(sorted(Counter(approx.vc_max_degree(g, Random(s)) for s in range(200)).items())),
            "edge_floor": len(nx.max_weight_matching(g, maxcardinality=True)),
            "clique_floor": floor,
            "groups": dict(sorted(Counter(map(len, groups)).items(), reverse=True)),
            "quick_floor": dict(sorted(Counter(quick).items())),
            "quick_groups": dict(sorted(Counter(map(len, quick_groups(g))).items(), reverse=True)),
        }
    for size in (6, 10, 20, 80):
        g, right = approx.johnson_graph(size)
        taken = {approx.vc_max_degree(g, Random(s)) for s in range(5)}
        out["trap"][size] = {"left": size, "right": len(right), "busiest_first": sorted(taken), "opt": approx.vc_exact(g)}
    json.dump(out, sys.stdout, indent=1, ensure_ascii=False)
    print()


if __name__ == "__main__":
    main()
