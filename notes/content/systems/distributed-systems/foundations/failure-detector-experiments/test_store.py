"""Every order in which the reads and writes of up to four lock holders can
reach the store. Holder i has token i, reads the counter and writes back what
it read plus one. A holder may stall anywhere, so its write can arrive at any
time after its read. The one rule is that the lock service grants in order:
holder i+1 first reads after holder i has read (it stalled holding the lock).

Counts the orders in which an increment that the store accepted is missing
from the final value, with the check on reads and writes, on writes only, and
nowhere. Usage: python3 test_store.py"""
import itertools
import json

from store import Stale, Store


class WritesOnly(Store):
    def read(self, token):
        return self.value


class NoCheck(WritesOnly):
    def check(self, token):
        pass


def orders(n):
    ops = [(kind, i) for i in range(1, n + 1) for kind in ("read", "write")]
    for order in itertools.permutations(ops):
        at = {op: k for k, op in enumerate(order)}
        if any(at["read", i] > at["write", i] for i in range(1, n + 1)):
            continue
        if any(at["read", i] > at["read", i + 1] for i in range(1, n)):
            continue
        yield order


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


def table():
    out = {}
    for n in (2, 3, 4):
        every = list(orders(n))
        out[n] = {"orders": len(every)} | {
            name: sum(lost(t, o) > 0 for o in every)
            for name, t in (("none", NoCheck), ("writes", WritesOnly), ("both", Store))
        }
    return out


if __name__ == "__main__":
    t = table()
    assert all(row["both"] == 0 for row in t.values())
    assert all(row["writes"] > 0 for row in t.values())
    print(json.dumps(t, indent=1))
