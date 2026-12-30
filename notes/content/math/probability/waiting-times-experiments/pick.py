"""A weighted choice as a race. `python3 pick.py` checks it."""
from random import expovariate


def pick(weights):
    """One key, chosen by weight."""
    ring = {k: expovariate(w)
            for k, w in weights.items()
            if w > 0}
    return min(ring, key=ring.get)


def pick_several(weights, m):
    """m different keys: the first m to ring."""
    ring = {k: expovariate(w) for k, w in weights.items() if w > 0}
    return sorted(ring, key=ring.get)[:m]


if __name__ == "__main__":
    from collections import Counter
    from itertools import permutations
    from random import seed

    from scipy.stats import chisquare

    seed(1)
    w = {"a": 5, "b": 3, "c": 1.5, "d": 0.5}
    total, runs = sum(w.values()), 200_000
    got = Counter(pick(w) for _ in range(runs))
    p = chisquare([got[k] for k in w], [runs * w[k] / total for k in w]).pvalue
    print("pick:", {k: round(got[k] / runs, 4) for k in w}, f"p-value {p:.2f}")

    # First m: each next one is drawn by weight from those that are left.
    got = Counter(tuple(pick_several(w, 2)) for _ in range(runs))
    pairs = list(permutations(w, 2))
    want = [runs * w[i] / total * w[j] / (total - w[i]) for i, j in pairs]
    p2 = chisquare([got[q] for q in pairs], want).pvalue
    print(f"pick_several: 12 ordered pairs, p-value {p2:.2f}")
    assert min(p, p2) > 0.001
    assert all(pick({"a": 1, "never": 0}) == "a" for _ in range(1000))
