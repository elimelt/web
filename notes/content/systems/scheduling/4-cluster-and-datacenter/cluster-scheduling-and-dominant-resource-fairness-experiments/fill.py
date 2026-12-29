from fractions import Fraction


def fill(capacity, demands, count=max):
    """Give out whole tasks, one at a time, until none fits."""
    free = list(capacity)
    tasks = [0] * len(demands)
    level = [0] * len(demands)
    waiting = set(range(len(demands)))
    while waiting:
        u = min(waiting, key=lambda u: (level[u], u))
        need = demands[u]
        if any(n > f for n, f in zip(need, free)):
            waiting.remove(u)  # no task ends: it won't fit later
            continue
        free = [f - n for n, f in zip(need, free)]
        tasks[u] += 1
        level[u] = count(Fraction(tasks[u] * n, c)
                         for n, c in zip(need, capacity))
    return tasks
