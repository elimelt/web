#!/usr/bin/env python3
"""Which orders of the five steps of an unmap are safe?

Core 0 runs the steps in the given order. Core 1 runs a thread that keeps
using the address. Every interleaving of the two is searched, breadth first.
A core uses its copy of the entry if it has one, and otherwise reads the
table and takes a copy if the entry is still there. An interrupt can't be
lost, but any amount of time may pass before core 1 takes it.
An order fails when a core can use the address after the frame has a new owner.

Writes unmap_orders.json: for each order, null if it is safe, or the number
of events in the shortest run that ends in such a use.
"""
import json
from collections import deque
from itertools import permutations

STEPS = ("clear", "flush", "send", "wait", "free")


def search(steps):
    # done, entry present, copy on 0, copy on 1, frame reused, interrupt pending
    start = (0, True, True, True, False, False)
    queue, seen = deque([(start, 0)]), {start}
    while queue:
        (i, entry, c0, c1, reused, pending), n = queue.popleft()
        after = []
        for copy in (c0, c1):
            if reused and (copy or entry):
                return n + 1
        if entry and not c0:
            after.append((i, entry, True, c1, reused, pending))
        if entry and not c1:
            after.append((i, entry, c0, True, reused, pending))
        if pending:
            after.append((i, entry, c0, False, reused, False))
        if i < len(steps):
            step = steps[i]
            if step == "clear":
                after.append((i + 1, False, c0, c1, reused, pending))
            elif step == "flush":
                after.append((i + 1, entry, False, c1, reused, pending))
            elif step == "send":
                after.append((i + 1, entry, c0, c1, reused, True))
            elif step == "wait" and not pending:
                after.append((i + 1, entry, c0, c1, reused, pending))
            elif step == "free":
                after.append((i + 1, entry, c0, c1, True, pending))
        for state in after:
            if state not in seen:
                seen.add(state)
                queue.append((state, n + 1))
    return None


if __name__ == "__main__":
    result = {" ".join(p): search(p) for p in permutations(STEPS)}
    print(json.dumps(result, indent=0))
