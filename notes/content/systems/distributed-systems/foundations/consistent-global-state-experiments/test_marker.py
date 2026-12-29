#!/usr/bin/env python3
"""Runs marker.py on random graphs in random orders of delivery.

Checks that every snapshot ends and accounts for all the money when queues
keep their order, also when a process that has recorded is told to begin,
that an independent count of what was on the way agrees,
and that delivery out of order does lose or double money.

Usage: python3 test_marker.py
"""
import random
from collections import deque

from marker import MARKER, Process


def run(seed, in_order):
    rng = random.Random(seed)
    n = rng.randint(2, 6)
    # A ring keeps the graph strongly connected; other channels are random.
    edges = {(i, (i + 1) % n) for i in range(n)}
    edges |= {(i, j) for i in range(n) for j in range(n) if i != j and rng.random() < 0.4}
    queue = {e: deque() for e in edges}
    nodes = [
        Process(100, [i for i, j in edges if j == p], {j: queue[i, j] for i, j in edges if i == p})
        for p in range(n)
    ]
    late = 0
    log = []  # (what, process) in the order it happened, to recount from
    # Up to three processes begin on their own, some after a marker reached them.
    begin = {rng.randint(0, 40): p for p in rng.sample(range(n), rng.randint(1, min(n, 3)))}
    for step in range(100_000):
        if step in begin:
            late += nodes[begin[step]].saved is not None
            nodes[begin[step]].record()
        if step > max(begin) and all(p.saved is not None and not p.awaited for p in nodes):
            break
        busy = [e for e in edges if queue[e]]
        if busy and rng.random() < 0.55:
            e = rng.choice(busy)
            k = 0 if in_order else rng.randrange(len(queue[e]))
            message = queue[e][k]
            del queue[e][k]
            nodes[e[1]].receive(e[0], message)
            if message is not MARKER:
                log.append(("got", e, message, nodes[e[1]].saved is None))
        else:
            e = rng.choice(sorted(edges))
            if nodes[e[0]].balance:
                amount = rng.randint(1, nodes[e[0]].balance)
                nodes[e[0]].pay(e[1], amount)
                log.append(("sent", e, amount, nodes[e[0]].saved is None))
    else:
        raise AssertionError("the snapshot never ended")
    saved = sum(p.saved for p in nodes)
    caught = sum(sum(c) for p in nodes for c in p.channels.values())
    # On the way across the cut: sent before the sender recorded, not received
    # before the receiver did. Counted from the log alone.
    way = {e: sum(a for w, f, a, early in log if f == e and early and w == "sent")
           - sum(a for w, f, a, early in log if f == e and early and w == "got") for e in edges}
    return n * 100, saved + caught, all(sum(nodes[j].channels[i]) == way[i, j] for i, j in edges), late


wrong = again = 0
for seed in range(400):
    total, found, same, late = run(seed, True)
    assert found == total and same, seed
    again += late
    total, found, _, _ = run(seed, False)
    wrong += found != total
assert wrong > 200 and again > 40
print(f"400 snapshots right in order; {wrong} of 400 wrong out of order")
