from collections import Counter, deque
from collections import defaultdict


def max_flow(arrows, s, t):
    """An arrow is (from, to, capacity)."""
    room = defaultdict(Counter)
    for u, v, capacity in arrows:
        room[u][v] += capacity
        room[v][u] += 0

    sent = 0
    while True:
        prev = {s: None}
        queue = deque([s])
        while queue and t not in prev:
            u = queue.popleft()
            for v, free in room[u].items():
                if free and v not in prev:
                    prev[v] = u
                    queue.append(v)
        if t not in prev:
            return sent, set(prev)

        path, v = [], t
        while v != s:
            path.append((prev[v], v))
            v = prev[v]
        amount = min(room[u][v]
                     for u, v in path)
        for u, v in path:
            room[u][v] -= amount
            room[v][u] += amount
        sent += amount
