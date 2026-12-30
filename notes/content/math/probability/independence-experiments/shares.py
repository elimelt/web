"""Shamir's secret sharing (1979): any `need` of the shares give the secret
back, and fewer are independent of it. shares_test.py checks both."""
from secrets import randbelow

# A prime with room for a key of 256 bits.
Q = 2**521 - 1


def split(secret, need, among, q=Q):
    if not (0 <= secret < q and among < q):
        raise ValueError("the prime q is too small")
    # The secret, then need - 1 uniform coefficients.
    a = [secret] + [randbelow(q) for _ in range(need - 1)]
    return [
        (x, sum(c * x**i for i, c in enumerate(a)) % q)
        for x in range(1, among + 1)
    ]


def join(shares, q=Q):
    total = 0
    for x, y in shares:
        weight = 1
        for z, _ in shares:
            if z != x:
                # pow(..., -1, q) divides by z - x.
                weight = weight * z * pow(z - x, -1, q) % q
        total += y * weight
    return total % q
