def bellman_ford(n, edges, s):
    """Distances from s, or None if a negative
    cycle can be reached from s."""
    dist = [float("inf")] * n
    dist[s] = 0
    for _ in range(n):
        changed = False
        for u, v, cost in edges:
            if dist[u] + cost < dist[v]:
                dist[v] = dist[u] + cost
                changed = True
        if not changed:
            return dist
    return None
