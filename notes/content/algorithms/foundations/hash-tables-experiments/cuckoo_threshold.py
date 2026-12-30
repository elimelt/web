"""How full a cuckoo table can get when each key has two slots and a slot has
room for several keys, in the limit of a large table. Slots are the nodes of
a random graph and keys its edges. The table fits the keys as long as the
part in which every slot is wanted by more than `room` keys has at most
`room` keys per slot (Fernholz and Ramachandran 2007; Cain, Sanders and
Wormald 2007)."""
from math import exp, factorial


def at_least(k, x):
    return 1 - sum(exp(-x) * x**i / factorial(i) for i in range(k))


def limit(room):
    lo, hi = 0.01, 50
    for _ in range(100):
        x = (lo + hi) / 2
        degree = x * at_least(room, x) / at_least(room + 1, x)
        lo, hi = (x, hi) if degree < 2 * room else (lo, x)
    return x / (2 * at_least(room, x)) / room


for room in (2, 4):
    print(f"room for {room}: {limit(room):.3f}")
