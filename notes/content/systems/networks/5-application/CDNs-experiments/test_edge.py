"""python3 test_edge.py"""

import unittest

from edge import Edge, Reply, Request, lifetime


class Shop:
    """An origin that greets whoever is logged in."""

    def __init__(self, rules):
        self.rules, self.asked, self.price = rules, 0, 6

    def __call__(self, request):
        self.asked += 1
        name = request.headers.get("cookie", "stranger")
        return Reply({"cache-control": self.rules}, f"Hello {name}, soup {self.price}")


def visit(edge, name, path="/"):
    return edge.get(Request("shop.example", path, {"cookie": name}))


class EdgeTest(unittest.TestCase):
    def setUp(self):
        self.clock = 0

    def edge(self, rules):
        shop = Shop(rules)
        return Edge(shop, lambda: self.clock), shop

    def test_lifetimes(self):
        for rules, seconds in [("max-age=60, s-maxage=86400", 86400), ("max-age=60", 60), ("private, max-age=60", 0),
                               ("no-store", 0), ("no-cache", 0), ("", 0), ("Max-Age=5", 5), ("s-maxage=0, max-age=60", 0)]:
            self.assertEqual(lifetime(Reply({"cache-control": rules}, "")), seconds, rules)

    def test_ines_gets_omars_page(self):
        edge, shop = self.edge("max-age=60")
        self.assertEqual(visit(edge, "Omar").body, "Hello Omar, soup 6")
        self.assertEqual(visit(edge, "Ines").body, "Hello Omar, soup 6")
        self.assertEqual(shop.asked, 1)

    def test_private_is_the_cure(self):
        edge, shop = self.edge("private, max-age=60")
        visit(edge, "Omar")
        self.assertEqual(visit(edge, "Ines").body, "Hello Ines, soup 6")
        self.assertEqual(shop.asked, 2)

    def test_expiry_age_and_purge(self):
        edge, shop = self.edge("max-age=60, s-maxage=86400")
        visit(edge, "x")
        shop.price = 7
        self.clock = 3600
        old = visit(edge, "x")
        self.assertEqual((old.body, old.headers["age"]), ("Hello x, soup 6", "3600"))
        edge.purge("shop.example", "/")
        self.assertEqual(visit(edge, "x").body, "Hello x, soup 7")
        self.clock += 86400
        visit(edge, "x")
        self.assertEqual(shop.asked, 3)

    def test_a_copy_from_another_cache_keeps_its_age(self):
        region, shop = self.edge("max-age=60")
        edge = Edge(region.get, lambda: self.clock)
        visit(region, "x")
        self.clock = 50
        self.assertEqual(visit(edge, "x").headers["age"], "50")
        self.clock = 59
        self.assertEqual(visit(edge, "x").headers["age"], "59")
        self.clock = 60
        visit(edge, "x")
        self.assertEqual(shop.asked, 2)

    def test_paths_are_separate(self):
        edge, shop = self.edge("max-age=60")
        visit(edge, "Omar", "/a"), visit(edge, "Omar", "/b")
        self.assertEqual(shop.asked, 2)


if __name__ == "__main__":
    unittest.main()
