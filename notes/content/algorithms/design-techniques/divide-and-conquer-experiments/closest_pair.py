from heapq import merge
from math import dist, inf

def closest(points):
    """Smallest distance between two of the points."""
    points = sorted(points)
    best = inf

    def solve(p):  # returns p sorted by y
        nonlocal best
        if len(p) < 2:
            return p
        mid = len(p) // 2
        line = p[mid][0]
        by_y = list(merge(solve(p[:mid]), solve(p[mid:]),
                          key=lambda q: q[1]))
        strip = [q for q in by_y if abs(q[0] - line) < best]
        for i, q in enumerate(strip):
            for j in range(i + 1, len(strip)):
                if strip[j][1] - q[1] >= best:
                    break
                best = min(best, dist(q, strip[j]))
        return by_y

    solve(points)
    return best
