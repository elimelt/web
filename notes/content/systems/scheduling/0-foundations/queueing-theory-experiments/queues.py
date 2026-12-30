def wait_one(rate, size, spread=1):
    """Mean wait at one server."""
    # spread: variance / mean², 1 if exponential
    load = rate * size
    return load * size * (1 + spread) / 2 / (1 - load)


def wait_many(rate, size, servers):
    """Mean wait, one line."""
    busy = rate * size  # servers
    load = busy / servers
    weight = below = 1  # no jobs
    for n in range(1, servers):
        weight *= busy / n
        below += weight
    full = weight * busy / servers / (1 - load)
    chance = full / (below + full)
    return chance * size / servers / (1 - load)


def waits(jobs):
    """jobs: (arrival, size), in order."""
    free = 0
    for arrival, size in jobs:
        start = max(arrival, free)
        yield start - arrival
        free = start + size
