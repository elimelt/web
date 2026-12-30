"""Run `python3 shares_test.py` in this folder."""
from collections import Counter
from itertools import combinations, product

import shares
from shares import Q, join, split


def polynomial(a, x, q):
    return sum(c * x**i for i, c in enumerate(a)) % q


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
print("  secret 3 goes with slope", next(a for a in range(31) if (3 + 3 * a) % 31 == 3),
      "- without that slope the third person could rule it out")

# split() itself, with every value its random numbers can take.
for q, need, among in [(5, 2, 4), (7, 3, 5), (5, 4, 4)]:
    seen = {}
    for secret in range(q):
        for draw in product(range(q), repeat=need - 1):
            numbers = iter(draw)
            shares.randbelow = lambda n: next(numbers)
            out = split(secret, need, among, q)
            for some in combinations(out, need):
                assert join(some, q) == secret
            for some in combinations(out, need - 1):
                where = tuple(x for x, _ in some)
                seen.setdefault(where, {}).setdefault(secret, Counter())[tuple(y for _, y in some)] += 1
    for where, by_secret in seen.items():
        table = list(by_secret.values())
        assert all(t == table[0] for t in table)  # the same for every secret
        assert len(table[0]) == q ** (need - 1) and set(table[0].values()) == {1}
    print(f"q = {q}, any {need} of {among}: joined right from every {need}; every {need - 1} shares are uniform, whatever the secret")

# A modulus that isn't prime leaks: with 32, share 2 has the parity of the secret.
leak = Counter((s % 2, (s + 2 * a) % 2) for s in range(32) for a in range(32))
print("modulo 32, (parity of secret, parity of share 2):", dict(leak))
assert set(leak) == {(0, 0), (1, 1)}

from secrets import randbelow
shares.randbelow = randbelow
for _ in range(200):
    s = randbelow(2**256)
    out = split(s, 3, 5)
    assert all(join(some) == s for some in combinations(out, 3))
    assert all(join(some) != s for some in combinations(out, 2))
print("200 random secrets of 256 bits, 3 of 5: joined right from all 10 triples, wrong and without an error from all 10 pairs")

# A modulus that is too small would lose the secret, or hand it to person q.
for secret, among, q in [(Q, 5, Q), (-1, 5, Q), (13, 31, 31)]:
    try:
        split(secret, 2, among, q)
    except ValueError:
        continue
    raise AssertionError("split took a secret or a number of people that the prime has no room for")
print("a secret or a number of people not below the prime: refused")

# Adding shares: phones with x in {0, 1, 2}, modulo 7, two servers.
q = 7
for n in (1, 2):
    alone, published = {}, {}  # a server's list, then also the other's total
    for xs in product(range(3), repeat=n):
        for rs in product(range(q), repeat=n):
            other = sum(x - r for x, r in zip(xs, rs)) % q
            assert (sum(rs) + other) % q == sum(xs)
            alone.setdefault(xs, Counter())[rs] += 1
            published.setdefault(xs, Counter())[rs, other] += 1
    for one, two in combinations(alone, 2):
        assert alone[one] == alone[two]
        assert (published[one] == published[two]) == (sum(one) == sum(two))
print("phones' numbers: a server's list alone says nothing; with the published totals it says the sum and nothing else")
