"""Two Bloom filters, each full at 10 bits per key, joined with "or".

The bit positions are drawn at random, as an ideal hash function would.
Prints the share of absent keys let through by one filter, by the two joined,
and by the two joined when each was made large enough for all the keys.
    python3 bloom_merge.py > bloom_merge.txt
"""
import math
import numpy as np

KEYS, PROBES, ABSENT = 1_000_000, 7, 4_000_000


def fill(rng, bits, n):
    table = np.zeros(bits, dtype=bool)
    table[rng.integers(bits, size=n * PROBES)] = True
    return table


def let_through(rng, table):
    hit = np.ones(ABSENT, dtype=bool)
    for _ in range(PROBES):
        hit &= table[rng.integers(len(table), size=ABSENT)]
    return hit.mean()


def formula(bits, n):
    return (1 - math.exp(-PROBES * n / bits)) ** PROBES


rng = np.random.default_rng(4)
for name, bits in (("room for its own keys", 10 * KEYS), ("room for all keys", 20 * KEYS)):
    a, b = fill(rng, bits, KEYS), fill(rng, bits, KEYS)
    print(f"{name}: one {let_through(rng, a):.4%} (formula {formula(bits, KEYS):.4%}), "
          f"joined {let_through(rng, a | b):.4%} (formula {formula(bits, 2 * KEYS):.4%})")
