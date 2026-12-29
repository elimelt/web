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
    idle: nobody else is waiting for the machine."""
    if t.gb_done == 0:
        return False  # no speed to go by yet
    left = minutes_left(t)
    fresh = t.gb / usual_speed
    if idle:
        return fresh < left
    # Two machines for `fresh`, or one machine for `left`?
    return 2 * fresh < left
