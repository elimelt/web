"""The programs on the page. Each takes its randomness from choose(options)."""
from collections import defaultdict
from fractions import Fraction


def shuffle(a, choose):
    n = len(a)
    for i in range(n):
        j = choose(range(n))
        a[i], a[j] = a[j], a[i]
    return tuple(a)


def fisher_yates(a, choose):
    n = len(a)
    for i in range(n):
        j = choose(range(i, n))
        a[i], a[j] = a[j], a[i]
    return tuple(a)


def off_by_one(a, choose):
    n = len(a)
    for i in range(n - 1):
        j = choose(range(i + 1, n))
        a[i], a[j] = a[j], a[i]
    return tuple(a)


def hand(a, k, choose):
    n = len(a)
    for i in range(k):
        j = choose(range(i, n))
        a[i], a[j] = a[j], a[i]
    return frozenset(a[:k])


def sample(n, k, choose):
    chosen = set()
    for j in range(n - k + 1, n + 1):
        t = choose(range(1, j + 1))
        chosen.add(j if t in chosen else t)
    return frozenset(chosen)


class Fork(Exception):
    pass


def audit(program):
    chance = defaultdict(Fraction)
    todo = [((), Fraction(1))]
    while todo:
        picks, p = todo.pop()
        script = iter(picks)

        def choose(options):
            for pick in script:
                return pick
            raise Fork(options)

        try:
            chance[program(choose)] += p
        except Fork as fork:
            options, = fork.args
            for x in options:
                todo.append((picks + (x,), p / len(options)))
    return dict(chance)
