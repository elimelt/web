"""Tests for versions.py: Figure 3 of the paper, random histories against the
true happened-before relation, the case the clocks miss, and a write made after
a read that missed one.

    python3 versions_test.py
"""

import random

from versions import covers, get, put


def figure_3():
    x, y, z = [], [], []
    d1 = put("Sx", [x, y, z], {}, "D1")
    d2 = put("Sx", [x, y, z], get([x])[1], "D2")
    assert (d1, d2) == ({"Sx": 1}, {"Sx": 2})
    ctx = get([x])[1]
    assert put("Sy", [y], ctx, "D3") == {"Sx": 2, "Sy": 1}
    assert put("Sz", [z], ctx, "D4") == {"Sx": 2, "Sz": 1}
    values, ctx = get([x, y, z])
    assert values == {"D3", "D4"} and ctx == {"Sx": 2, "Sy": 1, "Sz": 1}
    assert put("Sx", [x, y, z], ctx, "D5") == {"Sx": 3, "Sy": 1, "Sz": 1}
    assert get([x, y, z])[0] == {"D5"}


def random_histories(runs=2000):
    """Every client writes back what it just read from the node it writes to.

    Then clocks order two versions exactly as their histories do, and a read
    of all replicas returns exactly the versions that no other one replaced.
    """
    rng = random.Random(7)
    for _ in range(runs):
        nodes = {n: [] for n in "ABC"}
        history, clocks = {}, {}
        for i in range(rng.randrange(1, 12)):
            node = rng.choice("ABC")
            reach = [node] + [n for n in "ABC" if n != node and rng.random() < 0.5]
            seen, ctx = get([nodes[node]])
            history[i] = set(seen).union(*(history[v] for v in seen)) if seen else set()
            clocks[i] = put(node, [nodes[n] for n in reach], ctx, i)
        for a in clocks:
            for b in clocks:
                if a != b:
                    assert covers(clocks[a], clocks[b]) == (b in history[a])
        live = {i for i in clocks if not any(i in h for h in history.values())}
        assert get(list(nodes.values()))[0] == live


def same_node_twice():
    """Two clients read the same version, and both write through Sx."""
    x = []
    put("Sx", [x], {}, "book")
    _, phone = get([x])
    _, laptop = get([x])
    a = put("Sx", [x], phone, "book, pen")
    b = put("Sx", [x], laptop, "book, mug")
    assert (a, b) == ({"Sx": 2}, {"Sx": 3})
    return get([x])[0]


def after_a_miss():
    """A client misses a write, then writes through the node that answered it.

    The write it missed and its own are rivals, so both are kept.
    """
    a, d = [], []
    put("A", [a, d], {}, "book")
    put("A", [a], get([a])[1], "book, pen")
    stale, ctx = get([d])
    assert stale == {"book"}
    put("D", [d, a], ctx, "book, mug")
    assert get([a, d])[0] == {"book, pen", "book, mug"}
    # The same when the node that answered had never heard of the cart.
    a, d = [], []
    put("A", [a], {}, "book, pen")
    put("D", [d, a], get([d])[1], "mug")
    assert get([a, d])[0] == {"book, pen", "mug"}


if __name__ == "__main__":
    figure_3()
    random_histories()
    after_a_miss()
    left = same_node_twice()
    assert left == {"book, mug"}  # the pen is gone, and no read shows a conflict
    print("all pass. Two clients through one node, what is left:", left)
