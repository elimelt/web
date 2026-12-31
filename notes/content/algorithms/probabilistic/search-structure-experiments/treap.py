"""The tree that a set of keys and their random heights define, and
the insertion and deletion that keep a tree equal to it. The note on
skip lists and treaps prints lines of this file. Run it to test it:
    python3 treap.py
"""
from collections import namedtuple

Node = namedtuple("Node", "key height left right")


def shape(heights):
    """The tree for a dict of key: height."""
    if not heights:
        return None
    # max() keeps the first of equals: the smallest key
    top = max(sorted(heights), key=heights.get)
    left = {k: h for k, h in heights.items() if k < top}
    right = {k: h for k, h in heights.items() if k > top}
    return Node(top, heights[top], shape(left), shape(right))


def split(tree, key):
    """The keys below key, and the others."""
    if tree is None:
        return None, None
    if tree.key < key:
        low, high = split(tree.right, key)
        return tree._replace(right=low), high
    low, high = split(tree.left, key)
    return low, tree._replace(left=high)


def join(low, high):
    """One tree again; all of low is below all of high."""
    if low is None or high is None:
        return low or high
    # >=: of two equally high, the smaller key goes on top
    if low.height >= high.height:
        return low._replace(right=join(low.right, high))
    return high._replace(left=join(low, high.left))


def insert(tree, key, height):
    low, high = split(tree, key)
    new = Node(key, height, None, None)
    return join(join(low, new), high)


def delete(tree, key):
    if key < tree.key:
        return tree._replace(left=delete(tree.left, key))
    if key > tree.key:
        return tree._replace(right=delete(tree.right, key))
    return join(tree.left, tree.right)


def test():
    """Random sets in random order, then random deletions: the tree is
    always the one that shape() gives for what is there."""
    import random

    r = random.Random(0)
    for trial in range(2000):
        keys = r.sample(range(100), r.randrange(30))
        if trial % 2:  # a treap's priorities: no ties
            drawn = {k: r.random() for k in keys}
        else:  # a skip list's heights: many ties
            drawn = {k: next(i for i in range(1, 99) if r.random() < 0.5) for k in keys}
        tree = None
        for k in keys:
            tree = insert(tree, k, drawn[k])
        assert tree == shape(drawn)
        extra = 200
        assert delete(insert(tree, extra, r.randrange(1, 9)), extra) == tree
        r.shuffle(keys)
        for k in keys:
            del drawn[k]
            tree = delete(tree, k)
            assert tree == shape(drawn)
    print("2,000 random sets, orders and deletions: every tree is the one shape() gives")


if __name__ == "__main__":
    test()
