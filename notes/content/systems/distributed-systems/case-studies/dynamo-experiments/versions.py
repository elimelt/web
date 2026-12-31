def covers(a, b):
    """Whether clock a counts every write that b counts."""
    return all(a.get(node, 0) >= n for node, n in b.items())


def remaining(versions):
    """Drop each version that another one covers."""
    return [(clock, value) for clock, value in versions
            if not any(covers(other, clock) and other != clock
                       for other, _ in versions)]


def get(replicas):
    found = remaining([v for held in replicas for v in held])
    context = {}
    for clock, _ in found:
        for node, n in clock.items():
            context[node] = max(n, context.get(node, 0))
    return {value for _, value in found}, context


def put(node, replicas, context, value):
    """Node takes the write. Its own copies are replicas[0]."""
    own = [clock.get(node, 0) for clock, _ in replicas[0]]
    count = max(own, default=0)
    clock = {**context, node: count + 1}
    for held in replicas:
        held[:] = remaining(held + [(clock, value)])
    return clock
