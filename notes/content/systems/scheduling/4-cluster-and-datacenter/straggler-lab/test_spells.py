"""python3 test_spells.py: spells_fast.c gives the same schedule as run() in spells.py."""

import random
import tempfile

from spells import POLICIES, TICKS, build, run, run_fast, world


def test_same_schedule():
    with tempfile.TemporaryDirectory() as d:
        exe = build(d)
        for load in (0.5, 0.85):
            for spell in (0.5, 4, 32):
                for policy in POLICIES:
                    js, eps = world(random.Random(7), load, 40, spell)
                    slow = run(policy, js, eps)
                    times, totals = run_fast(exe, policy, js, eps)
                    assert times == [(j.finished - j.arrival) / TICKS for j in js], (load, spell, policy)
                    assert totals == {k: slow[k] for k in totals}


if __name__ == "__main__":
    test_same_schedule()
    print("ok test_same_schedule")
