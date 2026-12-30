"""How many different problems do the answers leave? Every count in the note.

    python3 leftovers.py        # writes leftovers.json

A leftover is the set of people who have not been answered yet. People are
asked from the front of the list. A yes also removes everyone who clashes.
"""
import itertools
import json
import random
import re
import sys
from collections import Counter

import knapsack_states
import schedule_cached
from schedule_table import schedule

sys.setrecursionlimit(10**5)

# (start, end, price) in the order they wrote in. Searched for: an instance
# that is bad in this order. The page shows hour 9 + t / 2.
NINE = [(11, 15, 9), (2, 6, 2), (18, 22, 5), (15, 17, 5), (6, 11, 5),
        (2, 4, 1), (16, 18, 3), (9, 12, 9), (15, 21, 5)]

ORDERS = {
    "as written": lambda r: 0,
    "highest price first": lambda r: -r[2],
    "longest first": lambda r: r[0] - r[1],
    "shortest first": lambda r: r[1] - r[0],
    "last to leave first": lambda r: -r[1],
    "first to leave first": lambda r: r[1],
    "last to arrive first": lambda r: -r[0],
    "first to arrive first": lambda r: r[0],
}


def clash(a, b):
    return a[0] < b[1] and b[0] < a[1]


def leftovers(reqs):
    """Every set of open people that some answers reach, as bit masks."""
    n = len(reqs)
    keep = [sum(1 << j for j in range(n) if not clash(reqs[i], reqs[j])) for i in range(n)]
    seen, todo = set(), [(1 << n) - 1]
    while todo:
        s = todo.pop()
        if s in seen:
            continue
        seen.add(s)
        if s:
            first = s & -s
            todo += [s & ~first, s & ~first & keep[first.bit_length() - 1]]
    return seen


def series(reqs):
    """Every way of answering, stopped after any number of questions."""
    if not reqs:
        return 1
    first, *rest = reqs
    return 1 + series(rest) + series([r for r in rest if not clash(r, first)])


def brute(reqs):
    return max(sum(r[2] for r in c)
               for k in range(len(reqs) + 1) for c in itertools.combinations(reqs, k)
               if not any(clash(a, b) for a, b in itertools.combinations(c, 2)))


def all_orders(reqs):
    """How many of the n! orders give each count.

    What an order costs from some point on depends only on the set of people
    already asked, so 2^n sets do the work of n! orders.
    """
    n = len(reqs)

    def cost(asked, p):
        """Different leftovers in which p is the next one to ask."""
        rest = frozenset(range(n)) - asked
        out = set()
        for k in range(len(asked) + 1):
            for yes in itertools.combinations(asked, k):
                if any(clash(reqs[a], reqs[b]) for a, b in itertools.combinations(yes, 2)):
                    continue
                left = frozenset(q for q in rest if not any(clash(reqs[q], reqs[a]) for a in yes))
                if p in left:
                    out.add(left)
        return len(out)

    table = {frozenset(range(n)): Counter({1: 1})}  # the empty leftover
    for k in range(n - 1, -1, -1):
        for c in itertools.combinations(range(n), k):
            asked, total = frozenset(c), Counter()
            for p in set(range(n)) - asked:
                extra = cost(asked, p)
                for m, ways in table[asked | {p}].items():
                    total[m + extra] += ways
            table[asked] = total
    return table[frozenset()], len(table)


def with_ties(reqs, key):
    """The fewest and the most leftovers when equal keys may stand in any order."""
    groups = [list(g) for _, g in itertools.groupby(sorted(reqs, key=key), key)]
    orders = itertools.product(*(itertools.permutations(g) for g in groups))
    sizes = {len(leftovers(list(itertools.chain(*o)))) for o in orders}
    return [min(sizes), max(sizes)]


def solved(reqs):
    schedule_cached.best.cache_clear()
    schedule_cached.best(tuple(reqs))
    return schedule_cached.best.cache_info().misses


def rand_requests(n, seed, T=1000, L=100):
    r = random.Random(seed)
    out = []
    for _ in range(n):
        s = r.randrange(T)
        out.append((s, s + r.randint(1, L), r.randint(1, 100)))
    return out


def late(reqs):
    return sorted(reqs, key=lambda r: -r[1])


if __name__ == "__main__":
    out = {"nine": NINE, "best": brute(NINE), "orders": {}}
    for name, key in ORDERS.items():
        o = sorted(NINE, key=key)
        s = leftovers(o)
        assert len(s) == solved(o) and schedule_cached.best(tuple(o)) == out["best"]
        out["orders"][name] = len(s)
        out["series"] = series(o)
        # one end for every selection without a clash, in every order
        free = sum(not any(clash(a, b) for a, b in itertools.combinations(c, 2))
                   for k in range(10) for c in itertools.combinations(NINE, k))
        assert out["series"] == 2 * free - 1

    out["ties"] = {name: with_ties(NINE, ORDERS[name])
                   for name in ("highest price first", "longest first")}

    counts, sets = all_orders(NINE)
    assert sum(counts.values()) == 362880
    # the set-by-set count against orders counted one by one
    r = random.Random(0)
    for _ in range(30):
        small = rand_requests(5, r.random(), 12, 6)
        plain = Counter(len(leftovers(p)) for p in itertools.permutations(small))
        assert plain == all_orders(small)[0]
    out["all_orders"] = {"sets": sets, "counts": dict(sorted(counts.items()))}

    for t in range(400):
        J = rand_requests(r.randint(0, 9), t, 30, 12)
        want = brute(J)
        for key in ORDERS.values():
            o = sorted(J, key=key)
            assert schedule_cached.best(tuple(o)) == want
            assert len(leftovers(o)) == solved(o)
        assert schedule(J)[0] == want
        assert len(leftovers(late(J))) == len(J) + 1
        # first to leave first: (last yes, next to ask) says who is left
        n = len(J)
        assert len(leftovers(sorted(J, key=lambda r: r[1]))) <= n * (n + 1) // 2 + 1

    out["random"] = {n: [{"as written": solved(J), "last to leave first": solved(late(J))}
                         for J in (rand_requests(n, s) for s in range(3))] for n in (20, 40)}
    # d days, two people a day who clash; one of each day writes in first
    out["days"] = {}
    for d in (4, 8, 16):
        J = [(10 * i, 10 * i + 4, 2) for i in range(d)] + [(10 * i + 2, 10 * i + 8, 3) for i in range(d)]
        out["days"][d] = [solved(J), solved(late(J))]
        assert out["days"][d] == [2 ** (d + 1) - 1, 2 * d + 1]
    out["knapsack"] = knapsack_states.counts()
    text = json.dumps(out, indent=1)
    text = re.sub(r"\[\s+([^][{}]*?)\s+\]", lambda m: "[" + " ".join(m[1].split()) + "]", text)
    open("leftovers.json", "w").write(text)
    print(text)
