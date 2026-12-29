def eligible(task, queue):
    """Is v at or below the average V?"""
    v = task["v"]
    return sum(t["weight"] * (t["v"] - v)
               for t in queue) >= 0

def pick(queue):
    behind = [t for t in queue if eligible(t, queue)]
    return min(behind, key=lambda t: t["deadline"])
