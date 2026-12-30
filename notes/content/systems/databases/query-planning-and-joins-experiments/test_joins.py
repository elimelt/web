"""python3 -m unittest test_joins.py, or python3 test_joins.py"""
import json
import pathlib
import random
import unittest
from collections import defaultdict, namedtuple
from itertools import permutations

from joins import cheapest_order, hash_join, merge_join, nested_loop

C = namedtuple("C", "id name")
O = namedtuple("O", "id cust_id total")


class Joins(unittest.TestCase):
    def test_all_three_agree_with_brute_force(self):
        rng = random.Random(1)
        for _ in range(300):
            ids = rng.sample(range(12), rng.randrange(0, 9))
            cs = [C(i, f"c{i}") for i in ids]
            os_ = [O(i, rng.randrange(12), rng.randrange(9)) for i in range(rng.randrange(0, 25))]
            want = sorted((c, o) for c in cs for o in os_ if c.id == o.cust_id)
            index = defaultdict(list)
            for o in os_:
                index[o.cust_id].append(o)
            scan = lambda i: [o for o in os_ if o.cust_id == i]
            self.assertEqual(sorted(nested_loop(cs, scan)), want)
            self.assertEqual(sorted(nested_loop(cs, lambda i: index[i])), want)
            self.assertEqual(sorted(hash_join(cs, os_)), want)
            by = lambda o: o.cust_id
            self.assertEqual(sorted(merge_join(sorted(cs), sorted(os_, key=by))), want)


def trees(items):
    """Every unordered binary tree over the items."""
    if len(items) == 1:
        yield items[0]
        return
    first, rest = items[0], items[1:]
    for mask in range(2 ** len(rest) - 1):
        left = [first] + [r for i, r in enumerate(rest) if mask >> i & 1]
        right = [r for i, r in enumerate(rest) if not mask >> i & 1]
        for a in trees(left):
            for b in trees(right):
                yield a, b


class Order(unittest.TestCase):
    def test_search_matches_every_tree(self):
        rng = random.Random(2)
        for n in (2, 3, 4, 5):
            for _ in range(40):
                tables = "ABCDE"[:n]
                edges = {frozenset((tables[i], tables[rng.randrange(i)])) for i in range(1, n)}
                for _ in range(rng.randrange(3)):
                    if n > 2:
                        edges.add(frozenset(rng.sample(tables, 2)))
                size = {}
                rows = lambda s: size.setdefault(s, rng.randrange(1, 1000))
                linked = lambda a, b: any(len(e & a) == 1 and len(e & b) == 1 for e in edges)

                def cost(t):
                    if isinstance(t, str):
                        return 0, frozenset(t)
                    (ca, a), (cb, b) = cost(t[0]), cost(t[1])
                    if not linked(a, b):
                        return float("inf"), a | b
                    return ca + cb + rows(a | b), a | b

                want = min(cost(t)[0] for t in trees(list(tables)))
                got, plan = cheapest_order(tables, rows, linked)[frozenset(tables)]
                self.assertEqual(got, want)
                self.assertEqual(cost(plan)[0], want)


if __name__ == "__main__":
    unittest.main()
