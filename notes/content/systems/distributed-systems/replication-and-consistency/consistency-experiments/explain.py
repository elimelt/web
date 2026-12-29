from collections import namedtuple

Op = namedtuple("Op", "client kind place start end")

def explain(left, before, place="café", failed=None):
    """An order that makes every read right, or None."""
    failed = set() if failed is None else failed
    if not left:
        return []
    if (*left, place) in failed:
        return None
    for op in left:
        if any(before(other, op) for other in left):
            continue  # something else has to come first
        if op.kind == "saw" and op.place != place:
            continue  # wrong at this moment, try later
        rest = [other for other in left if other != op]
        now = op.place if op.kind == "set" else place
        order = explain(rest, before, now, failed)
        if order is not None:
            return [op, *order]
    failed.add((*left, place))
    return None

def linearizable(ops):
    return explain(ops, lambda a, b: a.end < b.start)

def own_order(a, b):
    return a.client == b.client and a.end < b.start

def sequential(ops):
    return explain(ops, own_order)

def causal(ops):
    """One order per client: its operations, all writes."""
    before = causes(ops)
    return {
        me: explain([op for op in ops
                     if op.client == me or op.kind == "set"],
                    before)
        for me in {op.client for op in ops}
    }

def causes(ops):
    """Own order, a write before the reads that saw it,
    and every chain of these."""
    links = {(a, b) for a in ops for b in ops
             if own_order(a, b)
             or (a.kind, b.kind, a.place) == ("set", "saw", b.place)}
    while more := {(a, d) for a, b in links for c, d in links
                   if b == c} - links:
        links |= more
    return lambda a, b: (a, b) in links
