"""Checks ranks.py, the scheduler printed in the note, against policies.py.

FIFO, SJF, SRPT and round robin with a one-second quantum must give the same
total response time on random whole-second jobs. Run: python3 check_ranks.py
"""
import random

import policies
import ranks


def total(jobs, name):
    js = [ranks.Job(a, s) for a, s in jobs]
    ranks.run(js, ranks.RANK[name])
    return sum(j.done - j.arrived for j in js)


rng = random.Random(3)
for _ in range(3000):
    jobs = sorted((rng.randrange(20), rng.randint(1, 9)) for _ in range(rng.randint(1, 9)))
    arr, size = [a for a, _ in jobs], [s for _, s in jobs]
    for name, theirs in (("FIFO", policies.fifo), ("SJF", policies.sjf), ("SRPT", policies.srpt),
                         ("RR", lambda a, s: policies.rr(a, s, 1))):
        want = sum(theirs(arr, size)) - sum(arr)
        assert abs(total(jobs, name) - want) < 1e-6, (name, jobs, total(jobs, name), want)
print("3000 random job sets: FIFO, SJF, SRPT and RR agree with policies.py")
