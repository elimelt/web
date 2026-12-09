"""AS topologies shared by the GoBGP harness and the reference simulator.

An edge (a, b, "p2c") makes a the provider of b; (a, b, "peer") is a
settlement-free peering. Under policy "plain" every route is accepted with the
same LOCAL_PREF and exported to every neighbor (shortest AS path wins), the
setting of Labovitz et al.'s clique; under "gr" the Gao-Rexford rules apply.
"""

ORIGIN_PREFIX = "203.0.113.0/24"


def clique(n):
    """Full mesh of n ASes; AS n originates (Labovitz et al. 2001, section V)."""
    nodes = list(range(1, n + 1))
    edges = [(a, b, "peer") for a in nodes for b in nodes if a < b]
    return {"id": f"clique{n}", "nodes": nodes, "edges": edges, "origin": n}


# Three tier-1 ASes peer in a full mesh; 4 and 5 buy transit from two of them
# and peer with each other; 6 and 8 are single-homed stubs; 7 is multihomed to
# 4 and 5 and originates the prefix.
GAO = {
    "id": "gao",
    "nodes": [1, 2, 3, 4, 5, 6, 7, 8],
    "edges": [
        (1, 2, "peer"), (1, 3, "peer"), (2, 3, "peer"),
        (1, 4, "p2c"), (2, 4, "p2c"), (2, 5, "p2c"), (3, 5, "p2c"),
        (4, 5, "peer"),
        (3, 6, "p2c"), (1, 8, "p2c"),
        (4, 7, "p2c"), (5, 7, "p2c"),
    ],
    "origin": 7,
}


def relationship(topo, me, other):
    """What `other` is to `me`: 'customer', 'peer' or 'provider'."""
    for a, b, kind in topo["edges"]:
        if kind == "peer" and {a, b} == {me, other}:
            return "peer"
        if kind == "p2c" and (a, b) == (me, other):
            return "customer"
        if kind == "p2c" and (a, b) == (other, me):
            return "provider"
    raise KeyError((me, other))


def neighbors(topo, me):
    out = []
    for a, b, _ in topo["edges"]:
        if a == me:
            out.append(b)
        elif b == me:
            out.append(a)
    return sorted(out)
