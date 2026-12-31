"""A count with integer noise, made from random bits alone. The page prints the lines below."""

from fractions import Fraction
from secrets import randbelow


def coin(p):
    # True with probability p, a fraction. No rounding.
    return randbelow(p.denominator) < p.numerator

def coin_exp(g):
    # True with probability e**-g, for a fraction g >= 0.
    if g > 1:
        return coin_exp(Fraction(1)) and coin_exp(g - 1)
    i = 1
    while coin(g / i):
        i += 1
    return i % 2 == 1

def noise(eps):
    # eps is a Fraction above 0.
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
