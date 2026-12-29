"""Checks counters.py and the note's claims about the card game.

  python3 check_counters.py

1. Every distinct order of the two hands on the page, by exact search.
2. counters.py on random streams: the bounds, the match between two places
   with throws and three without, and the merge.
"""
import random
from collections import Counter
from functools import lru_cache

from counters import merge, misra_gries, space_saving


def orders_without_a(hand, k=2):
    """(orders that end with no A on the table, all distinct orders)"""

    @lru_cache(None)
    def go(left, table):
        if not any(left):
            return int("A" not in dict(table)), 1
        lost = total = 0
        for i, n in enumerate(left):
            if n:
                now = Counter(dict(table))
                x = "ABCDE"[i]
                if x in now or len(now) < k:
                    now[x] += 1
                else:
                    now -= Counter(list(now))
                a, b = go(left[:i] + (n - 1,) + left[i + 1:], tuple(sorted(now.items())))
                lost, total = lost + a, total + b
        return lost, total

    return go(tuple(hand), ())


for hand in [(5, 3, 3, 2), (4, 3, 3, 2)]:
    lost, total = orders_without_a(hand)
    print(f"hand {hand}: {lost:,} of {total:,} orders lose every A ({lost / total:.0%})")

twins = "ABCABCABCAADD"
assert misra_gries(twins, 2) == {"A": 2, "D": 2}
assert misra_gries("ABCABCABDACD", 2) == {}

rng = random.Random(1)
for trial in range(20_000):
    letters = "ABCDEFGHIJ"[: rng.randint(1, 10)]
    stream = rng.choices(letters, k=rng.randint(0, 60), weights=[rng.random() ** 3 + 0.01 for _ in letters])
    k, true, n = rng.randint(1, 6), Counter(stream), len(stream)
    low = misra_gries(stream, k)
    throws = (n - sum(low.values())) / (k + 1)
    assert throws == int(throws) and throws <= n / (k + 1)
    assert all(low.get(x, 0) <= true[x] <= low.get(x, 0) + throws for x in letters)
    count, taken = space_saving(stream, k + 1)
    floor = min(count.values()) if len(count) == k + 1 else 0
    assert sum(count.values()) == n and floor == throws and floor <= n / (k + 1)
    assert {x: c - floor for x, c in count.items() if c > floor} == low
    assert all(count[x] - taken[x] <= true[x] <= count[x] and taken[x] <= floor for x in count)
    assert all(true[x] <= floor for x in letters if x not in count)
    top = sorted(true.values(), reverse=True)
    assert all(floor <= (n - sum(top[:j])) / (k + 1 - j) for j in range(k + 1))  # few heavy names, lower floor
    cut = rng.randint(0, n)
    both = merge(misra_gries(stream[:cut], k), misra_gries(stream[cut:], k), k)
    lost = (n - sum(both.values())) / (k + 1)
    assert len(both) <= k and all(both[x] <= true[x] <= both[x] + lost for x in letters)
print("20,000 random streams: bounds, match and merge hold")
