from collections import Counter, defaultdict, deque


def max_flow(arrows, s, t):
    """arrows: (from, to, capacity) triples."""
    room = defaultdict(Counter)
    for u, v, capacity in arrows:
        room[u][v] += capacity
        room[v][u] += 0

    sent = 0
    while True:
        came_from = {s: None}
        queue = deque([s])
        while queue and t not in came_from:
            u = queue.popleft()
            for v in room[u]:
                if room[u][v] > 0 and v not in came_from:
                    came_from[v] = u
                    queue.append(v)
        if t not in came_from:
            return sent, set(came_from)

        path, v = [], t
        while v != s:
            path.append((came_from[v], v))
            v = came_from[v]
        amount = min(room[u][v] for u, v in path)
        for u, v in path:
            room[u][v] -= amount
            room[v][u] += amount
        sent += amount
