"""Shamir's secret sharing (1979): any `need` of the shares give the secret
back, and fewer are independent of it. shares_test.py checks both."""
from secrets import randbelow

P = 2**127 - 1  # a prime above every secret


def split(secret, need, among, p=P):
    # The secret, then need - 1 fresh random numbers.
    a = [secret] + [randbelow(p) for _ in range(need - 1)]
    return [
        (x, sum(c * x**i for i, c in enumerate(a)) % p)
        for x in range(1, among + 1)
    ]


def join(shares, p=P):
    total = 0
    for x, y in shares:
        weight = 1
        for z, _ in shares:
            if z != x:
                # Dividing by z - x: p must be prime.
                weight = weight * z * pow(z - x, -1, p) % p
        total += y * weight
    return total % p
