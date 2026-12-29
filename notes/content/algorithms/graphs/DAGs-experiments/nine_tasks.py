"""Checks what the note says about the nine tasks, order() and the bound.

    python3 -I nine_tasks.py > nine-tasks.json     (about a minute)

Every one of the 362,880 lists is run in each of the eight settings of the
figure. nine-tasks.json is what the figure's test compares itself with.
"""

import itertools
import json
import os
import random
import sys
from collections import Counter
from fractions import Fraction

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from order import chains, longest_first, order, schedule

AFTER = {1: [9], 2: [], 3: [], 4: [5, 6, 7, 8], 5: [], 6: [], 7: [], 8: [], 9: []}
HOURS = dict(zip(AFTER, [3, 2, 2, 2, 4, 4, 4, 4, 9]))
SLOW = [2, 3, 4, 5, 6, 7, 1, 8, 9]


def valid(after, seq):
    at = {v: i for i, v in enumerate(seq)}
    return len(at) == len(after) and all(at[v] < at[w] for v in after for w in after[v])


def bound(after, hours, p):
    """(no list is faster, no list is slower)"""
    work, chain = sum(hours.values()), max(chains(after, hours).values())
    return max(Fraction(work, p), chain), Fraction(work, p) + (1 - Fraction(1, p)) * chain


def settings():
    for workers, less, dropped in itertools.product((3, 4), (0, 1), (0, 1)):
        after = {**AFTER, 4: [7, 8]} if dropped else AFTER
        yield workers, less, dropped, after, {v: h - less for v, h in HOURS.items()}


def stuck(after):
    """The tasks that order() can't reach."""
    waits = Counter(w for v in after for w in after[v])
    ready, left = [v for v in after if not waits[v]], set(after)
    while ready:
        v = ready.pop()
        left.discard(v)
        for w in after[v]:
            waits[w] -= 1
            if not waits[w]:
                ready.append(w)
    return sorted(left)


def main():
    # One valid order in ten: 1 before 9 (1/2), and 4 first of the five 4..8 (1/5).
    good = sum(valid(AFTER, s) for s in itertools.permutations(AFTER))
    assert good == 36288 and good * 10 == 362880
    assert valid(AFTER, order(AFTER))

    # What a fourth worker does to each of the lists.
    change = Counter()
    for s in itertools.permutations(AFTER):
        three, four = (schedule(AFTER, HOURS, p, s)[1] for p in (3, 4))
        change["longer" if four > three else "shorter" if four < three else "same"] += 1
    assert change == {"shorter": 146448, "same": 198288, "longer": 18144}

    # Drop any two of 4's arrows, or all four: 16 h.
    for keep in [*itertools.combinations([5, 6, 7, 8], 2), ()]:
        assert schedule({**AFTER, 4: list(keep)}, HOURS, 3, list(AFTER))[1] == 16

    # An extra arrow 8 -> 4 leaves five tasks stuck, of which two are on the cycle.
    assert stuck({**AFTER, 8: [4]}) == [4, 5, 6, 7, 8]
    # Starting from the tasks that nobody waits for, order() would end with these.
    assert [v for v in AFTER if not AFTER[v]] == [2, 3, 5, 6, 7, 8, 9]

    # Longest chain first can lose too: five tasks, one arrow, two workers.
    five, h5 = {1: [4], 2: [], 3: [], 4: [], 5: []}, dict(zip(range(1, 6), [6, 3, 5, 4, 2]))
    none = {v: [] for v in five}
    assert schedule(five, h5, 2, longest_first(five, h5))[1] == 10
    assert schedule(none, h5, 2, longest_first(none, h5))[1] == 11

    # Three workers, six tasks of one hour and one of three: the long one last or first.
    seven, h7 = {v: [] for v in range(7)}, {v: 1 for v in range(6)} | {6: 3}
    assert schedule(seven, h7, 3, [0, 1, 2, 3, 4, 5, 6])[1] == 5
    assert schedule(seven, h7, 3, [6, 0, 1, 2, 3, 4, 5])[1] == 3

    # Random graphs: order() is valid, raises on cycles, and Graham's bound holds.
    rng = random.Random(1)
    for _ in range(20000):
        n, p = rng.randint(1, 8), rng.randint(1, 4)
        names = rng.sample(range(n), n)
        g = {v: [] for v in names}
        for i, j in itertools.combinations(range(n), 2):
            if rng.random() < 0.3:
                g[names[i]].append(names[j])
        h = {v: rng.randint(1, 9) for v in g}
        assert valid(g, order(g)) and stuck(g) == []
        low, high = bound(g, h, p)
        assert low <= schedule(g, h, p, rng.sample(names, n))[1] <= high
        back = [(v, w) for v in g for w in g[v]]
        if back:
            v, w = rng.choice(back)
            try:
                order({**g, w: g[w] + [v]})
            except ValueError:
                pass
            else:
                raise AssertionError("missed a cycle")

    out = []
    for workers, less, dropped, after, hours in settings():
        counts = Counter(schedule(after, hours, workers, s)[1] for s in itertools.permutations(AFTER))
        chain = longest_first(after, hours)
        low, high = bound(after, hours, workers)
        assert low == min(counts) and max(counts) <= high
        out.append({
            "workers": workers, "less": less, "dropped": dropped,
            "fastest": min(counts), "slowest": max(counts), "bound": round(float(high), 2),
            "lists": {str(k): counts[k] for k in sorted(counts)},
            "in_order": schedule(after, hours, workers, list(AFTER)),
            "chain_list": chain, "chain": schedule(after, hours, workers, chain),
            "slow": schedule(after, hours, workers, SLOW),
        })
    print("[\n" + ",\n".join(json.dumps(r) for r in out) + "\n]")


if __name__ == "__main__":
    main()
