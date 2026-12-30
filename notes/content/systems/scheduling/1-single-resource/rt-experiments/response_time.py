from math import ceil


def slowest(tasks, i):
    """When task i is done at worst,
    or None if that is too late.

    tasks: (cost, period) pairs in whole
    units, the highest priority first.
    """
    cost, period = tasks[i]
    window = cost
    while window <= period:
        busy = cost
        for c, t in tasks[:i]:
            busy += ceil(window / t) * c
        if busy == window:
            return window
        window = busy
    return None


def never_late(tasks):
    tasks = sorted(
        tasks, key=lambda x: x[1]
    )
    return all(
        slowest(tasks, i)
        for i in range(len(tasks))
    )
