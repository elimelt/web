"""python3 test_copy_rule.py: the printed rule against runs stepped minute by minute."""

import random
import statistics as st

from copy_rule import Running, minutes_left, should_copy
from stage import tasks


def steps(gb, done, speed, copy_speed):
    """(steps until done, machine steps used) with a copy, or None for no copy."""
    a, b, t, used = done, 0, 0, 0
    while a < gb and b < gb:
        a += speed
        b += copy_speed or 0
        t += 1
        used += 2 if copy_speed else 1
    return t, used


def test_against_steps():
    r = random.Random(1)
    copied = [0, 0]
    for _ in range(5000):
        gb = r.randrange(1, 60) * 840  # divisible by every speed below
        speed, usual = r.choice([12, 20, 24, 60, 120, 140]), 120
        minutes = r.randrange(1, 40)
        done = speed * minutes
        if done >= gb:
            continue
        t = Running(gb, done, minutes)
        alone, with_copy = steps(gb, done, speed, None), steps(gb, done, speed, usual)
        # Whole steps can hide a difference of less than one.
        if abs(gb / usual - minutes_left(t)) > 1:
            assert should_copy(t, usual, idle=True) == (with_copy[0] < alone[0])
        if abs(2 * gb / usual - minutes_left(t)) > 2:
            assert should_copy(t, usual, idle=False) == (with_copy[1] < alone[1]), (t, alone, with_copy)
        copied[0] += should_copy(t, usual, True)
        copied[1] += should_copy(t, usual, False)
    assert copied[0] > copied[1] > 100


def test_on_the_stage():
    now = 2
    running = [Running(gb, gb * now / first, now) for gb, first, _ in tasks()]
    usual = st.median(t.gb_done / t.minutes for t in running)  # nothing has finished yet
    chosen = [i for i, t in enumerate(running) if should_copy(t, usual, True)]
    slow = [i for i, (gb, first, _) in enumerate(tasks()) if first > 1.2 * gb]
    assert chosen == slow and len(slow) == 6


def test_work_read_for_d():
    """D of the note: 8 GB left to read alone, about 12 with a copy."""
    d = Running(10, 2, 12)
    left = minutes_left(d)
    assert round(left) == 48 and should_copy(d, 1.0, False)
    slow = d.gb_done / d.minutes
    assert round(slow * left) == 8
    assert round(d.gb + slow * d.gb / 1.0, 1) == 11.7


def test_no_progress_yet():
    assert not should_copy(Running(10, 0, 1), 1.0, True)


if __name__ == "__main__":
    for name, f in list(globals().items()):
        if name.startswith("test_"):
            f()
            print("ok", name)
