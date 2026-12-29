from math import ceil


def slowest(tasks, i):
    """When task i finishes at worst, or None if too late.

    tasks holds (cost, period) pairs in whole time units,
    the highest priority first.
    """
    cost, period = tasks[i]
    window = cost
    while window <= period:
        busy = cost + sum(
            ceil(window / t) * c for c, t in tasks[:i]
        )
        if busy == window:
            return window
        window = busy
    return None


def never_late(tasks):
    tasks = sorted(tasks, key=lambda task: task[1])
    return all(slowest(tasks, i) for i in range(len(tasks)))
