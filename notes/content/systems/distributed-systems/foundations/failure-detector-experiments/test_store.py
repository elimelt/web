"""Every order in which the reads and writes of up to four lock holders can
reach the store. Holder i has token i, reads the counter and writes back what
it read plus one. A holder may stall anywhere, before its read or after it, so
the only rule is that each reads before it writes.

Counts the orders in which an increment that the store accepted is missing
from the final value, with the check on reads and writes, on writes only, and
nowhere. Then does the same for fence.sql on SQLite, where a holder claims the
row, reads and writes, and stops as soon as a statement changes no row; and
for a store that accepts a write only if the value read is still there, as S3
does with If-Match. Usage: python3 test_store.py"""
import itertools
import json
import os
import sqlite3

from store import Stale, Store


class WritesOnly(Store):
    def read(self, token):
        return self.value


class NoCheck(WritesOnly):
    def check(self, token):
        pass


def orders(n, steps):
    """Interleavings of n holders that each go through all the steps in turn."""
    def grow(done, left):
        if not any(left):
            yield tuple(done)
        for i in range(n):
            if left[i]:
                rest = left[:i] + (left[i] - 1,) + left[i + 1:]
                yield from grow(done + [(steps[-left[i]], i + 1)], rest)
    return grow([], (len(steps),) * n)


def lost(store_type, order):
    store, seen, accepted = store_type(0), {}, 0
    for kind, i in order:
        try:
            if kind == "read":
                seen[i] = store.read(i)
            elif i in seen:
                store.write(i, seen[i] + 1)
                accepted += 1
        except Stale:
            pass
    return accepted - store.value


here = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(here, "fence.sql")) as f:
    CLAIM, WRITE = [s for s in f.read().split(";") if s.strip()]


def lost_sql(db, order):
    db.execute("UPDATE counter SET value = 0, token = 0")
    seen, stopped, accepted = {}, set(), 0
    for kind, i in order:
        if i in stopped:
            continue
        if kind == "read":
            seen[i] = db.execute("SELECT value FROM counter").fetchone()[0]
            continue
        ok = db.execute(CLAIM, {"token": i}) if kind == "claim" else db.execute(WRITE, {"token": i, "value": seen[i] + 1})
        if ok.rowcount == 0:
            stopped.add(i)
        else:
            accepted += kind == "write"
    return accepted - db.execute("SELECT value FROM counter").fetchone()[0]


def lost_if_match(order):
    value, seen, accepted = 0, {}, 0
    for kind, i in order:
        if kind == "read":
            seen[i] = value
        elif seen[i] == value:
            value += 1
            accepted += 1
    return accepted - value


def table():
    out = {}
    for n in (2, 3, 4):
        every = list(orders(n, ("read", "write")))
        out[n] = {"orders": len(every)} | {
            name: sum(lost(t, o) > 0 for o in every)
            for name, t in (("none", NoCheck), ("writes", WritesOnly), ("both", Store))
        } | {"if-match": sum(lost_if_match(o) != 0 for o in every)}
    db = sqlite3.connect(":memory:", isolation_level=None)
    db.execute("CREATE TABLE counter (id INTEGER, value INTEGER, token INTEGER)")
    db.execute("INSERT INTO counter VALUES (1, 0, 0)")
    every = list(orders(3, ("claim", "read", "write")))
    out["fence.sql, 3 holders"] = {"orders": len(every), "lost": sum(lost_sql(db, o) != 0 for o in every)}
    return out


if __name__ == "__main__":
    t = table()
    sql = t["fence.sql, 3 holders"]
    assert sql["orders"] == 1680 and sql["lost"] == 0
    assert all(t[n]["both"] == t[n]["if-match"] == 0 < t[n]["writes"] for n in (2, 3, 4))
    assert (t[4]["orders"], t[4]["writes"]) == (2520, 1368)
    print(json.dumps(t, indent=1))
