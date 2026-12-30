"""Run `python3 shares_test.py` in this folder."""
from collections import Counter
from itertools import combinations, product

import shares
from shares import P, join, split


def polynomial(a, x, p):
    return sum(c * x**i for i, c in enumerate(a)) % p


# The example in the text: secret 13, slope 7, modulo 31.
line = [(x, polynomial([13, 7], x, 31)) for x in (1, 2, 3)]
print("secret 13, slope 7, modulo 31:", line)
assert line == [(1, 20), (2, 27), (3, 3)]
for pair in combinations(line, 2):
    assert join(pair, 31) == 13
fits = Counter(s for s in range(31) for a in range(31) if (s + 3 * a) % 31 == 3)
assert fits == Counter(range(31))
print("lines through (3, 3) modulo 31, by secret: one for each of", len(fits))
print("  secret 5 goes with slope", next(a for a in range(31) if (5 + 3 * a) % 31 == 3))

# split() itself, with every value its random numbers can take.
for p, need, among in [(5, 2, 4), (7, 3, 5), (5, 4, 4)]:
    seen = {}
    for secret in range(p):
        for draw in product(range(p), repeat=need - 1):
            numbers = iter(draw)
            shares.randbelow = lambda n: next(numbers)
            out = split(secret, need, among, p)
            for some in combinations(out, need):
                assert join(some, p) == secret
            for some in combinations(out, need - 1):
                where = tuple(x for x, _ in some)
                seen.setdefault(where, {}).setdefault(secret, Counter())[tuple(y for _, y in some)] += 1
    for where, by_secret in seen.items():
        table = list(by_secret.values())
        assert all(t == table[0] for t in table)  # the same for every secret
        assert len(table[0]) == p ** (need - 1) and set(table[0].values()) == {1}
    print(f"p = {p}, any {need} of {among}: joined right from every {need}; every {need - 1} shares are uniform, whatever the secret")

# A modulus that isn't prime leaks: with 32, share 2 has the parity of the secret.
leak = Counter((s % 2, (s + 2 * a) % 2) for s in range(32) for a in range(32))
print("modulo 32, (parity of secret, parity of share 2):", dict(leak))
assert set(leak) == {(0, 0), (1, 1)}

from secrets import randbelow
shares.randbelow = randbelow
for _ in range(200):
    s = randbelow(P)
    out = split(s, 3, 5)
    assert all(join(some) == s for some in combinations(out, 3))
print("200 random secrets below 2^127 - 1, 3 of 5: joined right from all 10 triples")
