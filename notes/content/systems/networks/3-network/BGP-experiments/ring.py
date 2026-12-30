"""Networks in a ring that each want to go through the next one.

Every network can reach the prefix directly. It would rather go through its
right-hand neighbour, which works only while that neighbour goes direct,
because no network here passes on a route it didn't get from the owner itself.
A choice is stable if nobody would change it. This tries all of them.

    python3 ring.py
"""

import itertools


def stable(direct):
    # A network goes direct exactly when its neighbour doesn't.
    n = len(direct)
    return all(direct[i] == (not direct[(i + 1) % n]) for i in range(n))


for size in range(2, 9):
    good = [c for c in itertools.product([True, False], repeat=size) if stable(c)]
    print(size, "networks:", len(good), "stable choices")
    assert len(good) == (0 if size % 2 else 2)
