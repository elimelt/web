"""The listings of the note: three joins and a join-order search.

Tested against brute force by test_joins.py.
"""
from itertools import combinations


def nested_loop(customers, orders_of):
    for c in customers:
        for o in orders_of(c.id):
            yield c, o


def hash_join(customers, orders):
    by_id = {c.id: c for c in customers}
    for o in orders:
        if o.cust_id in by_id:
            yield by_id[o.cust_id], o


def merge_join(customers, orders):
    # both already sorted by customer
    customers = iter(customers)
    c = next(customers, None)
    for o in orders:
        while c and c.id < o.cust_id:
            c = next(customers, None)
        if not c:
            return
        if c.id == o.cust_id:
            yield c, o


def cheapest_order(tables, rows, linked):
    # rows(s): rows that joining s makes
    # linked(a, b): whether a condition joins them
    # best[s]: (rows made so far, plan)
    best = {frozenset([t]): (0, t) for t in tables}
    for size in range(2, len(tables) + 1):
        for combo in combinations(tables, size):
            whole = frozenset(combo)
            for a in [s for s in best if s < whole]:
                b = whole - a
                if b not in best or not linked(a, b):
                    continue
                made = best[a][0] + best[b][0] + rows(whole)
                if whole not in best or made < best[whole][0]:
                    best[whole] = made, (best[a][1], best[b][1])
    return best
