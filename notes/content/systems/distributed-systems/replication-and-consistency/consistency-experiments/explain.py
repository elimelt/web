from collections import namedtuple
from functools import cache

Op = namedtuple("Op", "client kind place start end")

@cache
def explain(left, before, place="café"):
    """An order that makes every read right, or None."""
    if not left:
        return []
    for op in left:
        if any(before(other, op) for other in left):
            continue  # something else has to come first
        if op.kind == "saw" and op.place != place:
            continue  # wrong at this moment, try later
        rest = tuple(other for other in left if other != op)
        now = op.place if op.kind == "set" else place
        order = explain(rest, before, now)
        if order is not None:
            return [op, *order]
    return None

def linearizable(ops):
    return explain(ops, lambda a, b: a.end < b.start)

def own_order(a, b):
    return a.client == b.client and a.end < b.start

def sequential(ops):
    return explain(ops, own_order)

def caused(a, b):
    """b saw what a set. No place is set twice."""
    return (a.kind, b.kind) == ("set", "saw") \
        and a.place == b.place

def causal(ops):
    links = {(a, b) for a in ops for b in ops
             if own_order(a, b) or caused(a, b)}
    # a before b, b before c: a before c
    while more := {(a, c) for a, b in links
                   for x, c in links if x == b} - links:
        links |= more
    before = lambda a, b: (a, b) in links
    orders = []
    for me in sorted({op.client for op in ops}):
        seen = tuple(op for op in ops if op.client == me
                     or op.kind == "set")
        orders.append(explain(seen, before))
    return orders
