"""Problems a knapsack recursion meets, with equal (items left, space left)
pairs merged and without."""
import random
from functools import cache


def states(weights, W):
    layer, total = {W}, 1
    for w in weights:
        layer = layer | {c - w for c in layer if c >= w}
        total += len(layer)
    return total


def unmerged(weights, W):
    """Nodes of the bare recursion: every way of answering that fits the bag."""
    @cache
    def nodes(i, c):
        if i == len(weights):
            return 1
        yes = nodes(i + 1, c - weights[i]) if weights[i] <= c else 0
        return 1 + nodes(i + 1, c) + yes

    return nodes(0, W)


def counts(n=20):
    r = random.Random(0)
    small = [r.randint(1, 100) for _ in range(n)]
    out = {}
    for name, ws in (("1 to 100", small), ("powers of two", [2**i for i in range(n)])):
        out[name] = {"weights": ws, "W": sum(ws) // 2, "reached": states(ws, sum(ws) // 2),
                     "unmerged": unmerged(ws, sum(ws) // 2)}
    # the figure's six items and its bag
    for name, ws in (("six that meet", [10, 15, 20, 20, 25, 25]),
                     ("six that never meet", [11, 17, 20, 22, 23, 24])):
        out[name] = {"weights": ws, "W": 58, "reached": states(ws, 58), "unmerged": unmerged(ws, 58)}
    return out
