def covers(a, b):
    """Has clock a seen every write that b has?"""
    return all(a.get(node, 0) >= n for node, n in b.items())


def unsettled(versions):
    """Drop each version that another one covers."""
    return [(clock, value) for clock, value in versions
            if not any(covers(other, clock) and other != clock
                       for other, _ in versions)]


def get(replicas):
    found = unsettled([v for held in replicas for v in held])
    context = {}
    for clock, _ in found:
        for node, n in clock.items():
            context[node] = max(n, context.get(node, 0))
    return {value for _, value in found}, context


def put(node, replicas, context, value):
    """Node, whose own versions come first, takes the write."""
    count = max([c.get(node, 0) for c, _ in replicas[0]] + [0])
    clock = {**context, node: count + 1}
    for held in replicas:
        held[:] = unsettled(held + [(clock, value)])
    return clock
