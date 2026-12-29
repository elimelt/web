"""Checks response_time.py against the tick simulator, which knows nothing of
the recurrence: random task sets run for a whole hyperperiod.

  python3 -I test_response_time.py     (from any directory)
"""
import math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from response_time import never_late, slowest
from tick_sim import simulate

assert slowest([(2, 5), (4, 7)], 1) is None
assert slowest([(2, 5), (3, 7)], 1) == 5
assert never_late([(2, 4), (2, 8), (4, 16)])

rng = random.Random(3)
checked = late = 0
while checked < 3000:
    tasks = sorted(((0, rng.randint(2, 16)) for _ in range(rng.randint(1, 4))), key=lambda x: x[1])
    tasks = [(rng.randint(1, max(1, int(t * 0.7))), t) for _, t in tasks]
    span = math.lcm(*(t for _, t in tasks))
    if span > 1000 or not 0.7 < sum(c / t for c, t in tasks) <= 1:
        continue
    _, misses = simulate(tasks, "rm")
    assert never_late(tasks) == (not misses), tasks
    if not misses:
        # The first job of each task is its slowest: every task is released at 0.
        schedule, _ = simulate(tasks, "rm")
        for i, (c, t) in enumerate(tasks):
            done = [k + 1 for k, who in enumerate(schedule[:t]) if who == i][:c]
            assert slowest(tasks, i) == done[-1], (tasks, i)
            for r in range(0, span, t):
                done = [k + 1 for k in range(r, r + t) if schedule[k] == i][:c]
                assert done[-1] - r <= slowest(tasks, i)
    checked += 1
    late += bool(misses)
print(f"{checked} random sets agree, {late} of them late")
