"""The two short programs printed in the problems. check.py runs them."""
from random import random


def in_triangle():
    x = random()
    y = random() * (1 - x)
    return x, y


def count(limit):
    n = 0
    product = random()
    while product > limit:
        n += 1
        product *= random()
    return n
