"""Writes figure_fixtures.json: runs of dvsync.py (the Python reference) that
src/figures/systems/networks/3-network/routing/two-maps/model.test.ts and the old
test/dv-count.test.mjs compare with the figures' TypeScript models.

    python3 figure_reference.py
"""
import json, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dvsync

PRESETS = {
    "chain": ([[1], [0, 2], [1, 3], [2]], 3, (2, 3)),
    "loop": ([[1, 2, 3], [0, 2], [0, 1], [0]], 3, (0, 3)),
}


def random_graph(rnd):
    n = rnd.randint(3, 9)
    adj = [set() for _ in range(n)]
    for v in range(1, n):  # a random spanning tree keeps it connected
        u = rnd.randrange(v)
        adj[u].add(v)
        adj[v].add(u)
    for _ in range(rnd.randint(0, n)):
        u, v = rnd.sample(range(n), 2)
        adj[u].add(v)
        adj[v].add(u)
    adj = [sorted(x) for x in adj]
    edges = [(u, v) for u in range(n) for v in adj[u] if u < v]
    return adj, rnd.randrange(n), rnd.choice(edges)


cases = []
for pid, (adj, dest, cut) in PRESETS.items():
    for rule in ("none", "split", "poison"):
        cases.append({"preset": pid, "adj": adj, "dest": dest, "cut": list(cut), "rule": rule,
                      "states": dvsync.run(adj, dest, cut, rule)})
rnd = random.Random(2026)
for _ in range(150):
    adj, dest, cut = random_graph(rnd)
    for rule in ("none", "split", "poison"):
        cases.append({"adj": adj, "dest": dest, "cut": list(cut), "rule": rule,
                      "states": dvsync.run(adj, dest, cut, rule)})
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "figure_fixtures.json")
json.dump({"inf": dvsync.INF, "cases": cases}, open(out, "w"), separators=(",", ":"))
print(len(cases), "cases,", os.path.getsize(out), "bytes")
