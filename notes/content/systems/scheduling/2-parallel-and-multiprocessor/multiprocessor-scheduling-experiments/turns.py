"""Reference for the two time line figures: jumps from event to event.

Every CPU gives fixed turns of TURN ms to two threads in alternation, as a
Linux 6.18 kernel with a 4 ms tick does with two threads that never sleep.

  turns(step, shift)   programs A and B, a spinning thread of each on both
                       CPUs, CPU 2 switching `shift` ms after CPU 1. Returns
                       the time both take, divided by running them in turn.
  company(cpus)        one program with a thread on every CPU and a barrier
                       that sleeps, the last CPU shared with a busy thread.
                       Returns the time it takes, divided by the time alone.

Run from this directory:  python3 -I turns.py > turns.json
"""
import json
from fractions import Fraction as Fr

TURN = Fr(4)


def on(prog, t, shift):
    """Is prog on the CPU at time t, and when does that change?"""
    k = (t - shift) // TURN
    return k % 2 == prog, shift + (k + 1) * TURN


def run(prog, step, shifts, steps, always=()):
    """Time for `steps` steps; threads listed in `always` own their CPU."""
    t, done = Fr(0), 0
    left = [step] * len(shifts)
    while done < steps:
        nxt, moving = None, []
        for i, s in enumerate(shifts):
            here, change = (True, None) if i in always else on(prog, t, s)
            if here and left[i] > 0:
                moving.append(i)
                change = t + left[i] if change is None else min(change, t + left[i])
            if change is not None:
                nxt = change if nxt is None else min(nxt, change)
        for i in moving:
            left[i] -= nxt - t
        t = nxt
        if not any(left):
            left = [step] * len(shifts)
            done += 1
    return t


def turns(step, shift, periods=400):
    """Steady rate, measured between two late moments of the run."""
    n = max(40, int(periods * TURN / step / 8))
    slow = 0
    for prog in (0, 1):
        first, last = run(prog, step, [Fr(0), shift], n), run(prog, step, [Fr(0), shift], 5 * n)
        slow = max(slow, (last - first) / (4 * n) / (2 * step))
    return slow


def company(cpus, step=Fr(1), steps=400):
    shifts = [Fr(0)] * cpus
    first, last = (run(0, step, shifts, k * steps, always=range(cpus - 1)) for k in (1, 2))
    return (last - first) / (steps * step)


if __name__ == "__main__":
    out = {
        "turns": [
            [float(w), k / 5, round(float(turns(w, Fr(k, 5))), 4)]
            for w in (Fr(1), Fr(10), Fr(1, 10))
            for k in range(0, 41)
        ],
        "company": [[n, round(float(company(n)), 4)] for n in (2, 4, 8, 16)],
    }
    print(json.dumps(out, separators=(",", ":")))
