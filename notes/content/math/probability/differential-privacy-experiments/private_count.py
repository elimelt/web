"""A count with integer noise, made from random bits alone. The page prints the lines below."""

from fractions import Fraction
from secrets import randbelow


def coin(p):
    # True with chance p, a fraction. No rounding.
    return randbelow(p.denominator) < p.numerator

def coin_exp(g):
    # True with chance e**-g, for 0 <= g <= 1.
    k = 1
    while coin(g / k):
        k += 1
    return k % 2 == 1

def noise(eps):
    # eps is a Fraction, at most 1.
    up = down = 0
    while coin_exp(eps):
        up += 1
    while coin_exp(eps):
        down += 1
    return up - down

def private_count(true_count, eps):
    return true_count + noise(eps)


if __name__ == "__main__":
    print(private_count(41, Fraction(1, 2)))
