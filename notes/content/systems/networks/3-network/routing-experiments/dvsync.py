"""Synchronous-round RIP model for one destination (the reference for the figure).

Each round stands for one 30 s periodic update: every router sends its current
metric to each neighbour (subject to the split-horizon rule), then each router
processes the messages in increasing sender order with RIP's acceptance rule
(RFC 2453 s3.9.2): a message from the current next hop is always adopted; one
from another neighbour only if strictly better. Link cost is 1 and 16 means
unreachable. A route not refreshed for `timeout` rounds (180 s / 30 s = 6)
becomes unreachable. Unreachable routes keep being advertised at 16.

This is an independent implementation of the model in
src/figures/systems/networks/3-network/routing/two-maps/model.ts (vectorRound).
"""
INF = 16


def initial(adj, dest):
    """Shortest hop paths to dest; ties go to the lowest-numbered neighbour."""
    n = len(adj)
    dist = [INF] * n
    dist[dest] = 0
    frontier = [dest]
    while frontier:
        nxt = []
        for u in frontier:
            for w in adj[u]:
                if dist[w] == INF:
                    dist[w] = dist[u] + 1
                    nxt.append(w)
        frontier = nxt
    hop = [None] * n
    for v in range(n):
        if v != dest and dist[v] < INF:
            hop[v] = min(w for w in adj[v] if dist[w] == dist[v] - 1)
    return dist, hop


def run(adj, dest, cut, rule, timeout=6, max_rounds=60):
    """Returns the list of (metric, nexthop) states, index 0 = just after the cut."""
    a, b = cut
    adj = [list(x) for x in adj]
    metric, hop = initial(adj, dest)
    adj[a] = [w for w in adj[a] if w != b]
    adj[b] = [w for w in adj[b] if w != a]
    age = [0] * len(adj)
    for x, y in ((a, b), (b, a)):
        if hop[x] == y:
            metric[x] = INF
    states = [(list(metric), list(hop))]
    for _ in range(max_rounds):
        ads = {}  # (receiver) -> list of (sender, value)
        for x in range(len(adj)):
            for y in adj[x]:
                if hop[x] == y and rule == "split":
                    continue
                v = INF if (hop[x] == y and rule == "poison") else metric[x]
                ads.setdefault(y, []).append((x, v))
        new_m, new_h = list(metric), list(hop)
        refreshed = [False] * len(adj)
        for y in range(len(adj)):
            if y == dest:
                continue
            for x, v in sorted(ads.get(y, [])):
                m = min(v + 1, INF)
                if new_h[y] == x:
                    new_m[y] = m
                    if m < INF:
                        refreshed[y] = True
                elif m < new_m[y]:
                    new_m[y], new_h[y] = m, x
                    refreshed[y] = True
        for y in range(len(adj)):
            if y == dest or new_m[y] >= INF:
                age[y] = 0
                continue
            age[y] = 0 if refreshed[y] else age[y] + 1
            if age[y] >= timeout:
                new_m[y] = INF
                age[y] = 0
        metric, hop = new_m, new_h
        states.append((list(metric), list(hop)))
        if len(states) >= 2 and states[-1] == states[-2] and all(g == 0 for g in age):
            states.pop()
            break
    return states
