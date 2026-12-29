#!/usr/bin/env python3
"""Runs small look-aside programs in every order their steps can take.

A program is a generator that yields once before each operation on something
shared: the database, its replica or the cache. The search runs a schedule from
the start for every order there is, so nothing is sampled. The cache with
tokens is lookaside.py, the file the note prints.

Usage: python3 orders.py > orders.json     (python3 -m unittest orders checks)
"""
import json
import unittest
from pathlib import Path
from types import SimpleNamespace

from lookaside import WAIT, Cache

K = "lamp"
OLD, NEW, NEWER = 40, 35, 30


class Plain:
    """A cache that stores whatever it is given."""

    def __init__(self):
        self.value = {}

    def get(self, key, now):
        return self.value.get(key), None

    def set(self, key, value, token=None):
        self.value[key] = value
        return True

    def delete(self, key):
        self.value.pop(key, None)


class World:
    def __init__(self, tokens, replica):
        self.cache = Cache() if tokens else Plain()
        self.db = OLD
        self.replica = OLD if replica else None
        self.now = 1
        self.changes = 0  # what a waiting page waits for
        self.waiting = {}

    def read(self):
        return self.db if self.replica is None else self.replica


# One letter per step, as in the figure's model.
def page(w, name, g="G", r="R", s="S"):
    while True:
        yield g
        price, token = w.cache.get(K, w.now)
        if price is not None:
            return
        if token == WAIT:
            w.waiting[name] = w.changes
            continue
        w.waiting.pop(name, None)
        break
    yield r
    price = w.read()
    yield s
    if w.cache.set(K, price, token):
        w.changes += 1


def shop(w, name, new=NEW, letters="WD", first="write", put=False):
    def write():
        w.db = new

    def tell():
        w.cache.set(K, new) if put else w.cache.delete(K)
        w.changes += 1

    steps = [(letters[0], write), (letters[1], tell)]
    for letter, step in steps if first == "write" else steps[::-1]:
        yield letter
        step()


def copy(w, name, then_delete=False):
    """Replication. It can run once the primary has the new price."""
    yield "C"
    w.replica = w.db
    if then_delete:
        yield "D"
        w.cache.delete(K)
        w.changes += 1


def only_write(w, name):
    yield "W"
    w.db = NEW


def run(world, programs, schedule):
    """Replays a schedule; returns the world and the actors that can go next."""
    w = World(*world)
    live = {}
    for name, make in programs.items():
        g = make(w, name)
        live[name] = [g, next(g)]
    trace = ""
    for name in schedule:
        g, letter = live[name]
        trace += letter
        w.waiting.pop(name, None)
        try:
            live[name][1] = next(g)
        except StopIteration:
            del live[name]
    ready = [
        n for n in live
        if not (live[n][1] == "C" and w.db == w.replica)
        and w.waiting.get(n, -1) != w.changes
    ]
    return w, ready, live, trace


def every_order(world, programs):
    """All complete schedules, each with its trace and the world it leaves."""
    out, stack = [], [()]
    while stack:
        schedule = stack.pop()
        w, ready, live, trace = run(world, programs, schedule)
        if not live:
            out.append((trace, w))
        assert ready or not live, "nobody can move"
        stack += [(*schedule, n) for n in ready]
    return out


def two_shops(put):
    return {
        "a": lambda w, n: shop(w, n, NEW, "Aa", put=put),
        "b": lambda w, n: shop(w, n, NEWER, "Bb", put=put),
    }


CASES = {
    "plain": ((False, False), {"page": page, "shop": shop}),
    "first": ((False, False), {"page": page, "shop": lambda w, n: shop(w, n, first="tell")}),
    "token": ((True, False), {"page": page, "shop": shop}),
    "replica": ((True, True), {"page": page, "shop": shop, "copy": copy}),
    "log": ((True, True), {"page": page, "shop": only_write, "copy": lambda w, n: copy(w, n, True)}),
    # Not in the figures.
    "two shops that set": ((False, False), two_shops(True)),
    "two shops that delete": ((False, False), two_shops(False)),
    "log, and the shop deletes too": (
        (True, True),
        {"page": page, "shop": lambda w, n: shop(w, n, letters="Wd"), "copy": lambda w, n: copy(w, n, True)},
    ),
    "plain, replica": ((False, True), {"page": page, "shop": shop, "copy": copy}),
    "token, shop dies": ((True, False), {"page": page, "shop": only_write}),
    "token, two pages, two shops": (
        (True, False),
        {"p": page, "q": lambda w, n: page(w, n, "g", "r", "s"), **two_shops(False)},
    ),
    "plain, two pages, two shops": (
        (False, False),
        {"p": page, "q": lambda w, n: page(w, n, "g", "r", "s"), **two_shops(False)},
    ),
}


def results():
    out = {}
    for name, (world, programs) in CASES.items():
        ends = every_order(world, programs)
        cached = {t: w.cache.value.get(K) for t, w in ends}
        bad = sorted(t for t, w in ends if w.cache.value.get(K, w.db) != w.db)
        out[name] = {"orders": len(ends), "wrong": len(bad)}
        if len(ends) <= 40:
            out[name] |= {"which": bad, "cached": dict(sorted(cached.items()))}
    return out


class Orders(unittest.TestCase):
    def test_counts(self):
        got = {k: (v["orders"], v["wrong"]) for k, v in results().items()}
        self.assertEqual(got["plain"], (10, 1))
        self.assertEqual(got["first"], (10, 6))
        self.assertEqual(got["token"], (10, 0))
        self.assertEqual(got["replica"], (40, 2))
        self.assertEqual(got["log"], (20, 0))
        self.assertEqual(got["log, and the shop deletes too"][1], 0)
        self.assertEqual(got["two shops that set"], (6, 2))
        self.assertEqual(got["two shops that delete"], (6, 0))
        self.assertEqual(got["token, two pages, two shops"][1], 0)

    def test_one_at_a_time_and_expiry(self):
        c = Cache()
        price, first = c.get(K, 1)
        self.assertIsNone(price)
        self.assertEqual(c.get(K, 2), (None, WAIT))
        _, second = c.get(K, 11)  # the first holder is gone
        self.assertNotIn(second, (None, WAIT, first))
        self.assertFalse(c.set(K, OLD, first))
        self.assertTrue(c.set(K, NEW, second))
        self.assertFalse(c.set(K, OLD, second))
        self.assertEqual(c.get(K, 12), (NEW, None))
        c.delete(K)
        self.assertFalse(c.set(K, OLD, None))
        self.assertFalse(c.set(K, OLD, WAIT))

    def test_a_token_from_before_a_restart_is_refused(self):
        _, old = Cache().get(K, 1)
        c = Cache()  # restarted, and empty
        c.get(K, 2)
        c.delete(K)
        c.get(K, 3)
        self.assertFalse(c.set(K, OLD, old))

    def test_the_printed_page_waits_and_does_not_read_the_database(self):
        """page.py is what the note shows. Another page holds the token."""
        for holder_fills in (True, False):
            c, clock, reads = Cache(), [1.0], []
            _, theirs = c.get(K, clock[0])

            def sleep(seconds):
                clock[0] += seconds
                if holder_fills and clock[0] > 1.35:
                    c.set(K, NEW, theirs)

            def read(key):
                reads.append(key)
                return NEW

            names = {
                "cache": SimpleNamespace(get=lambda k: c.get(k, clock[0]), set=c.set),
                "db": SimpleNamespace(read=read), "sleep": sleep, "k": K, "WAIT": WAIT,
            }
            exec(Path(__file__).with_name("page.py").read_text(), names)
            self.assertEqual(names["p"], NEW)
            self.assertEqual(c.value[K], NEW)
            # A holder that never comes back costs ten seconds, then one read.
            self.assertEqual(len(reads), 0 if holder_fills else 1)
            self.assertAlmostEqual(clock[0], 1.4 if holder_fills else 11, delta=0.11)


if __name__ == "__main__":
    print(json.dumps(results(), indent=1))
