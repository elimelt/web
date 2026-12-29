def V(queue):
    """Where all would stand if the CPU were shared evenly."""
    weights = sum(t["weight"] for t in queue)
    return sum(t["weight"] * t["v"] for t in queue) / weights

def pick(queue):
    if len(queue) == 1:
        return queue[0]
    even = V(queue)
    behind = [t for t in queue if t["v"] <= even]
    return min(behind, key=lambda t: t["deadline"])
