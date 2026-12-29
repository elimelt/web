"""Every way to draw five lines between six dots.

Does it connect them all, and does it contain a loop? The two questions are
answered separately, by a search and by peeling off dots with a single line.
Then the count n - m = c - r is checked on every graph on six vertices.
"""

from collections import Counter
from itertools import combinations

N = 6
PAIRS = list(combinations(range(N), 2))


def pieces(lines):
    seen, count = set(), 0
    for start in range(N):
        if start in seen:
            continue
        count += 1
        todo = [start]
        while todo:
            u = todo.pop()
            seen.add(u)
            todo += [w for line in lines if u in line for w in line if w not in seen]
    return count


def has_loop(lines):
    while True:
        degree = Counter(dot for line in lines for dot in line)
        kept = [(u, v) for u, v in lines if degree[u] > 1 and degree[v] > 1]
        if len(kept) == len(lines):
            return bool(lines)
        lines = kept


def closers(lines):
    piece, count = list(range(N)), 0
    for u, v in lines:
        a, b = piece[u], piece[v]
        count += a == b
        piece = [b if p == a else p for p in piece]
    return count


if __name__ == "__main__":
    five = Counter((pieces(g) == 1, has_loop(g)) for g in combinations(PAIRS, 5))
    print(f"five lines: {sum(five.values()):,} ways")
    for connected in (True, False):
        for loop in (True, False):
            what = f"{'connected' if connected else 'not connected'}, {'a loop' if loop else 'no loop'}"
            print(f"  {what:24}{five[connected, loop]:6,}")

    total = 0
    for m in range(len(PAIRS) + 1):
        for g in combinations(PAIRS, m):
            assert N - m == pieces(g) - closers(g)
            assert (closers(g) > 0) == has_loop(g) == (closers(g[::-1]) > 0)
            total += 1
    print(f"n - m = c - r on all {total:,} graphs on six vertices")
