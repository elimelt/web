"""When is a second copy of a running task worth a machine?"""

from dataclasses import dataclass


@dataclass
class Running:
    gb: float       # size of the task's input
    gb_done: float  # read so far, as the task reports it
    minutes: float  # since it started


def minutes_left(t: Running) -> float:
    speed = t.gb_done / t.minutes
    return (t.gb - t.gb_done) / speed


def should_copy(t: Running, usual_speed: float, idle: bool):
    """usual_speed: GB a minute, the median of the tasks so far.
    idle: no other task is waiting for the machine."""
    if t.gb_done == 0:
        return False  # no speed measured yet
    left = minutes_left(t)
    fresh = t.gb / usual_speed
    if idle:
        return fresh < left
    # machine time with a copy < without one
    return 2 * fresh < left
