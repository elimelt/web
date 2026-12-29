"""Checks what the note claims, on random lists of up to 10 jobs with whole ends.

    python3 check_claims.py        (about 20 s, needs numpy and scipy)
"""
import random
from functools import cache
from itertools import permutations

import numpy as np
from scipy.optimize import linprog

from break_it import RULES, best, greedy, overlaps
from interval_scheduling import interval_scheduling
from most_valuable import most_valuable

rng = random.Random(5)


def meet(a, b):
    return a[0] < b[1] and b[0] < a[1]


def keep(jobs, key):
    kept = []
    for j in sorted(jobs, key=key):
        if not any(meet(j, k) for k in kept):
            kept.append(j)
    return kept


def machines(jobs):
    """Each job goes to the first machine where nothing overlaps it."""
    used = []
    for j in jobs:
        for m in used:
            if not any(meet(j, k) for k in m):
                m.append(j)
                break
        else:
            used.append([j])
    return len(used)


def latest_free(jobs):
    """In order of end, each job goes to the free machine whose last job ended latest."""
    ends = []
    for s, f in sorted(jobs, key=lambda j: j[1]):
        free = [e for e in ends if e <= s]
        if free:
            ends.remove(max(free))
        ends.append(f)
    return len(ends)


def recounted(jobs):
    """Fewest overlaps, counted again among the jobs still open, with the kindest ties."""
    @cache
    def go(left):
        count = {i: sum(meet(jobs[i], jobs[k]) for k in left) for i in left}
        low = min(count.values(), default=0)
        return max((1 + go(frozenset(k for k in left if not meet(jobs[i], jobs[k])))
                    for i in left if count[i] == low), default=0)
    return go(frozenset(range(len(jobs))))


def most_at_once(jobs):
    return max(sum(a <= s < b for a, b in jobs) for s, _ in jobs)


def touched(jobs, pins):
    """A pin at t stands in the last instant of the hour t to t + 1."""
    return all(any(s <= p < f for p in pins) for s, f in jobs)


def worth(jobs, value):
    """The largest total value of disjoint jobs, by trying every subset."""
    top = 0
    for mask in range(1 << len(jobs)):
        chosen = [i for i in range(len(jobs)) if mask >> i & 1]
        if all(not meet(jobs[i], jobs[k]) for i in chosen for k in chosen if i < k):
            top = max(top, sum(value[i] for i in chosen))
    return top


def cheapest_prices(jobs, value):
    """Least total price of pins, one per hour, when each job's pins must add up to its value."""
    end = max(f for _, f in jobs)
    inside = np.array([[-(s <= t < f) for t in range(end)] for s, f in jobs], float)
    return linprog(np.ones(end), A_ub=inside, b_ub=-np.array(value, float)).fun


def worst_tie(jobs):
    return min(greedy(p, RULES["fewest overlaps"]) for p in set(permutations(jobs)))


for _ in range(20000):
    jobs = []
    for _ in range(rng.randint(1, 10)):
        s = rng.randint(0, 11)
        jobs.append((s, s + rng.randint(1, 6)))
    top = best(jobs)
    ends = keep(jobs, lambda j: j[1])
    assert interval_scheduling(jobs) == ends and len(ends) == top
    assert touched(jobs, [f - 1 for _, f in ends])
    short = keep(jobs, lambda j: j[1] - j[0])
    assert touched(jobs, [p for s, f in short for p in (s, f - 1)]) and 2 * len(short) >= top
    assert machines(sorted(jobs, key=lambda j: j[0])) == most_at_once(jobs) == latest_free(jobs)
print("one pin per job kept by ends first, two by shortest first; starts first needs as many machines",
      "as jobs run at once, ends first too if it picks the machine that came free last: 20,000 lists")

for _ in range(1000):
    jobs = [(s, s + rng.randint(1, 5)) for s in (rng.randint(0, 9) for _ in range(rng.randint(1, 7)))]
    value = [rng.randint(1, 9) for _ in jobs]
    top = worth(jobs, value)
    assert abs(top - cheapest_prices(jobs, value)) < 1e-6
    # Jobs drawn twice would make the value of a kept (start, end) unclear.
    if len(set(jobs)) == len(jobs):
        kept = most_valuable([(s, f, v) for (s, f), v in zip(jobs, value)])
        assert all(not meet(a, b) for a in kept for b in kept if a != b)
        assert sum(value[jobs.index(j)] for j in kept) == top
print("most_valuable = every subset = cheapest pin prices from a linear program: 1,000 lists")

four = [(0, 1), (0, 2), (2, 3), (1, 4)]
print("ends first on", four, "uses", machines(four), "machines, most at once", most_at_once(four))

chain = [(0, 2), (1, 4), (3, 5), (4, 7), (6, 8), (7, 9), (8, 10)]
print("chain of seven: overlaps", [overlaps(j, chain) - 1 for j in chain], "worst tie keeps", worst_tie(chain), "best", best(chain))
nine = [(1, 3), (1, 4), (2, 4), (3, 6), (4, 7), (6, 9), (7, 10), (8, 11), (9, 11)]
# Every tie order is too many to list here; the figure's tests try them all.
print("nine jobs: this tie order keeps", greedy(nine, RULES["fewest overlaps"]), "best", best(nine))

eleven = [(0, 3)] + 3 * [(2, 5)] + [(3, 6), (5, 8), (7, 10)] + 3 * [(8, 11)] + [(10, 13)]
print("eleven jobs, overlaps counted again after each choice: kindest ties keep", recounted(eleven), "best", best(eleven))
print("one long job over ten short ones: starts first keeps",
      greedy([(0, 21)] + [(2 * i + 1, 2 * i + 2) for i in range(10)], RULES["starts first"]))

print("10 over 1 and 1:", worth([(0, 4), (0, 1), (3, 4)], [10, 1, 1]), cheapest_prices([(0, 4), (0, 1), (3, 4)], [10, 1, 1]))
print("3 over 2 and 2:", worth([(0, 4), (0, 1), (3, 4)], [3, 2, 2]), cheapest_prices([(0, 4), (0, 1), (3, 4)], [3, 2, 2]))
