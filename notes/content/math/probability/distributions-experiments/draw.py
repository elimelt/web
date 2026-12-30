"""What the "Draw" lines of the note need. checks.py runs them."""
from collections import Counter
from itertools import accumulate, takewhile
from math import cos, exp, floor, log, log1p, pi, sqrt, tan
from random import random, sample


def E():
    """Exponential, rate 1."""
    return -log(1 - random())


def Z():
    """Standard normal."""
    return sqrt(2 * E()) * cos(2 * pi * random())
