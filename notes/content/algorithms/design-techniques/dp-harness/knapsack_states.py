"""Different (items left, space left) pairs a cached knapsack reaches."""
import random


def states(weights, W):
    layer, total = {W}, 1
    for w in weights:
        layer = layer | {c - w for c in layer if c >= w}
        total += len(layer)
    return total


def counts(n=20):
    r = random.Random(0)
    small = [r.randint(1, 100) for _ in range(n)]
    out = {}
    for name, ws in (("1 to 100", small), ("powers of two", [2**i for i in range(n)])):
        out[name] = {"weights": ws, "W": sum(ws) // 2, "reached": states(ws, sum(ws) // 2)}
    out["no two alike"] = 2 ** (n + 1) - 1
    return out
