"""The two sketches printed in the note. two_sketches_test.py runs them."""
from collections import Counter
from math import ceil, log
from random import randrange


def walk(pairs, q):
    """The first value where the counts reach a share q."""
    pairs = sorted(pairs)
    left = q * sum(count for _, count in pairs)
    for value, count in pairs:
        left -= count
        if left < 1e-6:  # 0, but for rounding
            return value


class DDSketch:
    def __init__(self, alpha=0.01):
        self.gamma = (1 + alpha) / (1 - alpha)
        self.count = Counter()

    def add(self, x):
        self.count[ceil(log(x, self.gamma))] += 1

    def merge(self, other):
        self.count += other.count

    def quantile(self, q):
        g = self.gamma
        return walk(((2 * g**i / (g + 1), count)
                     for i, count in self.count.items()), q)


class KLL:
    def __init__(self, k=200):
        self.k, self.levels = k, [[]]

    def rooms(self):
        top = len(self.levels) - 1
        return [max(2, ceil(self.k * (2/3)**(top - h)))
                for h in range(top + 1)]

    def add(self, x):
        self.levels[0].append(x)
        self.tidy()

    def tidy(self):
        while sum(map(len, self.levels)) > sum(self.rooms()):
            # the lowest buffer that has outgrown its room
            h = min(h for h, room in enumerate(self.rooms())
                    if len(self.levels[h]) > room)
            if h + 1 == len(self.levels):
                self.levels.append([])
            level = self.levels[h]
            level.sort()
            odd = [level.pop()] if len(level) % 2 else []
            self.levels[h + 1] += level[randrange(2)::2]
            level[:] = odd

    def quantile(self, q):
        return walk(((x, 2**h)
                     for h, level in enumerate(self.levels)
                     for x in level), q)

    def merge(self, other):
        while len(self.levels) < len(other.levels):
            self.levels.append([])
        for mine, theirs in zip(self.levels, other.levels):
            mine += theirs
        self.tidy()
