"""Checks fill.py, the listing in the note, against drf-lab/fill_ref.py, which was
written separately, and against the numbers the note prints.

    python3 test_fill.py
"""
import random
import sys
from fractions import Fraction as F
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent / "drf-lab")]
import fill_ref  # noqa: E402
from fill import fill  # noqa: E402


def bound_holds(capacity, demands):
    """First moment a task doesn't fit: that user's level is above (1 - sum of task sizes) / n."""
    size = [max(F(n, c) for n, c in zip(d, capacity)) for d in demands]
    tasks, free = [0] * len(demands), list(capacity)
    while True:
        u = min(range(len(demands)), key=lambda u: (tasks[u] * size[u], u))
        if any(n > f for n, f in zip(demands[u], free)):
            return tasks[u] * size[u] > (1 - sum(size)) / len(demands)
        free = [f - n for n, f in zip(demands[u], free)]
        tasks[u] += 1


# The DRF paper's cluster: 9 CPUs, 18 GB.
assert fill((9, 18), [(1, 4), (3, 1)]) == [3, 2]
# Four users whose tasks are large: the last gets nothing, though a quarter holds one of its tasks.
big = (37, 73), [(7, 19), (5, 18), (1, 23), (0, 18)]
assert fill(*big) == [1, 1, 1, 0]
assert 18 <= F(73, 4)
# Four teams on 64 GPUs: 13 are left, and the last team's job needs 16, which is a quarter.
assert fill((64,), [(17,), (17,), (17,), (16,)]) == [1, 1, 1, 0]
# Adding up the shares: the first user could run 6 tasks on half of this cluster and gets 4.
assert fill((24, 24), [(2, 2), (4, 1)], count=sum) == [4, 4]
assert fill((24, 24), [(2, 2), (4, 1)]) == [6, 3]
# A lie that pays with whole tasks: (4, 1) gets three, and five by claiming (5, 3).
assert fill((36, 40), [(11, 7), (4, 1)]) == [2, 3]
assert fill((36, 40), [(11, 7), (5, 3)]) == [1, 5]

rng = random.Random(29)
for _ in range(3000):
    cap = (rng.randint(4, 40), rng.randint(4, 80))
    demands = [(rng.randint(1, cap[0] // 2), rng.randint(0, cap[1] // 2)) for _ in range(rng.randint(2, 5))]
    for name, count in (("drf", max), ("asset", sum)):
        assert fill(cap, demands, count) == fill_ref.fill(name, cap, demands, limit=10**6)[1], (cap, demands, name)
    assert bound_holds(cap, demands), (cap, demands)
print("ok")
