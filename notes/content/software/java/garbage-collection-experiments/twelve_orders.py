"""Every order of four events in a concurrent mark, and which of them frees a live object.

Roots A and B are grey and B.f = C, which is white. The marker scans A and B once each. The
program stores C in A.f, then clears B.f. For each order and barrier this prints the event
that turned C grey, or null: then C is freed although A.f still refers to it.
Usage: python3 twelve_orders.py > twelve-orders.json
"""
import json
from itertools import permutations

EVENTS = ("scan A", "scan B", "A.f = C", "B.f = null")


def found_by(order, barrier):
    field = {"A": None, "B": "C"}
    for event in order:
        if event.startswith("scan"):
            reached = field[event[5]]
        elif event == "A.f = C":
            field["A"] = "C"
            reached = "C" if barrier == "insertion" else None
        else:
            reached = field["B"] if barrier == "deletion" else None
            field["B"] = None
        if reached:
            return event
    return None


if __name__ == "__main__":
    orders = [o for o in permutations(EVENTS) if o.index("A.f = C") < o.index("B.f = null")]
    print(json.dumps({b: {", ".join(o): found_by(o, b) for o in orders}
                      for b in ("none", "insertion", "deletion")}, indent=1))
