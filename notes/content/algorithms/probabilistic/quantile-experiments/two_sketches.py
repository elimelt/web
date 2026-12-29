"""The two sketches printed in the note. two_sketches_test.py runs them."""
from collections import Counter
from math import ceil, log
from random import randrange


def walk(pairs, q):
    """Where the counts reach a share q."""
    pairs = sorted(pairs)
    left = q * sum(c for _, c in pairs)
    for value, count in pairs:
        left -= count
        if left < 1e-6:  # 0, roughly
            return value


class DDSketch:
    def __init__(self, alpha=0.01):
        self.gamma = (1+alpha) / (1-alpha)
        self.count = Counter()

    def add(self, x):
        i = ceil(log(x, self.gamma))
        self.count[i] += 1

    def merge(self, other):
        self.count += other.count

    def quantile(self, q):
        g = self.gamma
        return walk([
            (2 * g**i / (g + 1), c)
            for i, c in self.count.items()
        ], q)


class KLL:
    def __init__(self, k=200):
        self.k, self.levels = k, [[]]

    def rooms(self):
        k, n = self.k, len(self.levels)
        return [
            max(2, ceil(k * (2/3)**i))
            for i in reversed(range(n))
        ]

    def add(self, x):
        self.levels[0].append(x)
        self.tidy()

    def tidy(self):
        levels = self.levels
        while (sum(map(len, levels))
               > sum(self.rooms())):
            # the lowest over its own room
            h = min(
                h for h, room
                in enumerate(self.rooms())
                if len(levels[h]) > room
            )
            if h + 1 == len(levels):
                levels.append([])
            level = levels[h]
            level.sort()
            even = len(level) // 2 * 2
            coin = randrange(2)
            kept = level[coin:even:2]
            levels[h + 1] += kept
            del level[:even]

    def quantile(self, q):
        levels = self.levels
        return walk([
            (x, 2**h)
            for h in range(len(levels))
            for x in levels[h]
        ], q)

    def merge(self, other):
        theirs = other.levels
        for h in range(len(theirs)):
            if h == len(self.levels):
                self.levels.append([])
            self.levels[h] += theirs[h]
        self.tidy()
