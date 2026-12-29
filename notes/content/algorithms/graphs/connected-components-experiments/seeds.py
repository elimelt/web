"""Steps per find over 100 seeds, for the table on the page. No timing.

  python3 seeds.py five-letter-words.txt > results/seeds.txt

Instead of walking, it keeps every vertex's depth: a merge puts each member of
the set that goes under one step deeper. The counts are those of
count_words.py, which walks; the first lines check that. Takes a few minutes.
"""
import random
import sys
from statistics import median_high

import numpy as np

from graphs import words

SEEDS = range(1, 101)
n, edges = words(sys.argv[1])


def run(rule, order, seed=0):
    """Mean steps per find and the height at the end, as count_words.py has them."""
    rnd = random.Random(seed)
    number = [rnd.random() for _ in range(n)]
    depth = np.zeros(n, dtype=np.int32)
    name = np.arange(n)
    members = [np.array([v]) for v in range(n)]
    steps = 0
    for u, v in order:
        steps += int(depth[u]) + int(depth[v])
        a, b = name[u], name[v]
        if a == b:
            continue
        flip = {
            "first under second": False,
            "smaller under larger": len(members[a]) > len(members[b]),
            "coin": rule == "coin" and rnd.random() < 0.5,
            "numbers": number[a] > number[b],
        }[rule]
        if flip:
            a, b = b, a
        depth[members[a]] += 1
        name[members[a]] = b
        members[b] = np.concatenate([members[b], members[a]])
        members[a] = None
    return steps / 2 / len(edges), int(depth.max())


def shuffled(seed):
    mixed = edges[:]
    random.Random(seed).shuffle(mixed)
    return mixed


for rule, seed, want in (("first under second", 0, (2545.65, 11278)), ("coin", 1, (1411.21, 6291)), ("numbers", 4, (1.37, 10))):
    mean, height = run(rule, edges, seed)
    assert (round(mean, 2), height) == want, (rule, mean, height)
mean, height = run("first under second", shuffled(2), 2)
assert (round(mean, 2), height) == (1249.73, 3062)
print("agrees with count_words.py on four runs\n")

print("rule                   edges          runs   steps per find: median, least, most     height: median, least, most")
for rule in ("first under second", "coin", "numbers", "smaller under larger"):
    for order in ("alphabetical", "shuffled"):
        once = order == "alphabetical" and rule in ("first under second", "smaller under larger")
        got = [run(rule, edges if order == "alphabetical" else shuffled(s), s) for s in ((0,) if once else SEEDS)]
        means, heights = (sorted(x) for x in zip(*got))
        print(f"{rule:<22} {order:<13} {len(got):>5}   {median_high(means):>10.2f} {means[0]:>9.2f} {means[-1]:>9.2f} {median_high(heights):>19} {heights[0]:>7} {heights[-1]:>7}", flush=True)
