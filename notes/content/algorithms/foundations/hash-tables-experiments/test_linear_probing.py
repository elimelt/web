"""Tests for linear_probing.py, and the cases the page's figures are checked against.

    python3 test_linear_probing.py            run the tests
    python3 test_linear_probing.py cases.json also write 150 random books
"""
import json
import random
import sys

import linear_probing as lp

BOOK = "cherry apple avocado banana date blueberry fig grape lemon lime mango".split()
lp.home = lambda table, key: (key if isinstance(key, int) else ord(key[0]) - 97) % len(table)


def fill(keys, size=16):
    table = [None] * size
    for k in keys:
        lp.put(table, k)
    return table


def hidden(table, line):
    """Keys that a search misses once this line is blank."""
    t = table[:]
    t[line] = None
    return [k for k in t if k is not None and not lp.find(t, k)]


def in_order(keys, size=16):
    """Robin Hood insertion: whoever has walked farther keeps the line."""
    t = [None] * size
    for k in keys:
        i, d = lp.home(t, k), 0
        while t[i] is not None:
            theirs = (i - lp.home(t, t[i])) % size
            if theirs < d:
                t[i], k, d = k, t[i], theirs
            i, d = (i + 1) % size, d + 1
        t[i] = k
    return t


def walked(t, i):
    return (i - lp.home(t, t[i])) % len(t)


def total(t):
    return sum(walked(t, i) for i in range(len(t)) if t[i] is not None)


def test_book():
    t = fill(BOOK)
    assert " ".join(k or "-" for k in t) == "apple avocado cherry banana date blueberry fig grape - - - lemon lime mango - -"
    lost = {k: hidden(t, i) for i, k in enumerate(t) if k}
    assert {k: len(v) for k, v in lost.items()} == dict(
        apple=1, avocado=2, cherry=2, banana=2, date=1, blueberry=1, fig=1, grape=0, lemon=1, lime=1, mango=0)
    assert " ".join(k or "-" for k in in_order(BOOK)) == "apple avocado banana blueberry cherry date fig grape - - - lemon lime mango - -"
    assert total(t) == total(in_order(BOOK)) == 12


def test_random():
    r = random.Random(1)
    for _ in range(20000):
        size = r.randint(3, 12)
        keys = r.sample(range(1000), r.randint(1, size - 1))
        t = fill(keys, size)
        # Names lost over all careless erases = lines walked over all names.
        assert sum(len(hidden(t, i)) for i in range(size) if t[i] is not None) == total(t)
        s = in_order(keys, size)
        assert total(s) == total(t) and [k is None for k in s] == [k is None for k in t]
        gone = r.choice(keys)
        lp.remove(t, gone)
        assert t == fill([k for k in keys if k != gone], size), (keys, gone)


def cases(path):
    r = random.Random(2)
    out = []
    for _ in range(150):
        words = [c + str(n) for n, c in enumerate(r.choices("abcdefghijklmnop", k=r.randint(1, 15)))]
        t = fill(words)
        line = r.choice([i for i in range(16) if t[i]])
        moved = t[:]
        lp.remove(moved, t[line])
        out.append(dict(words=words, table=t, line=line, hidden=hidden(t, line), moved=moved, ordered=in_order(words)))
    with open(path, "w") as f:
        json.dump(out, f, separators=(",", ":"))


if __name__ == "__main__":
    test_book()
    test_random()
    if len(sys.argv) > 1:
        cases(sys.argv[1])
    print("ok")
