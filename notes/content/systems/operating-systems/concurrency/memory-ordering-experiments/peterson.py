"""Peterson's lock on x86-TSO: every run, for each of 16 ways to place fences.

A thread's stores wait in its own first-in-first-out buffer; its loads look
there first, then in memory; a fence waits until the buffer is empty.
python3 peterson.py           the table
python3 peterson.py --json    the same as data, for the figure's tests
"""
import json
import sys
from collections import deque
from itertools import combinations

GAPS = ["flag0", "turn0", "flag1", "turn1"]  # a fence after this store of this thread


def search(fences, passes=1, swap=False, buffered=True):
    """Number of states, and the shortest run with both threads inside (or None)."""
    first = (((0, 0), (0, 0)), ((), ()), (0, 0, 0))  # (pc, pass), buffers, flag0 flag1 turn
    came, todo, bad = {first: None}, deque([first]), None
    while todo:
        state = todo.popleft()
        at, buffers, memory = state
        if bad is None and at[0][0] == at[1][0] == 6:
            bad = state

        def go(t, what, pc=None, buffer=None, mem=memory, turn=None):
            new_at, new_b = list(at), list(buffers)
            if pc is not None:
                new_at[t] = (pc, at[t][1] if turn is None else turn)
            if buffer is not None:
                new_b[t] = buffer
            new = (tuple(new_at), tuple(new_b), mem)
            if new not in came:
                came[new] = (state, (t, what))
                todo.append(new)

        def write(t, place, value, pc, turn=None):
            if buffered:
                go(t, f"store {place}={value}", pc, buffers[t] + ((place, value),), turn=turn)
            else:
                go(t, f"store {place}={value}", pc, mem=put(memory, place, value), turn=turn)

        for t in (0, 1):
            (pc, turn), buffer = at[t], buffers[t]
            other = 1 - t
            see = lambda place: next((v for p, v in reversed(buffer) if p == place), memory[place])
            if buffer:
                (place, value), rest = buffer[0], buffer[1:]
                go(t, f"arrive {place}={value}", buffer=rest, mem=put(memory, place, value))
            stores = [(t, 1), (2, other)]
            if swap:
                stores.reverse()
            if pc in (0, 2):
                write(t, *stores[pc // 2], pc + 1)
            elif pc in (1, 3):
                fence = GAPS[t * 2 + pc // 2] in fences
                if not (fence and buffer):
                    go(t, "fence" if fence else "", pc + 1)
            elif pc == 4:
                go(t, f"load {other}={see(other)}", 5 if see(other) else 6)
            elif pc == 5:
                go(t, f"load 2={see(2)}", 4 if see(2) == other else 6)
            elif pc == 6:
                go(t, "leave", 7)
            elif pc == 7:
                again = turn + 1 < passes
                write(t, t, 0, 0 if again else 8, turn + 1 if again else turn)
    run = []
    while bad and came[bad]:
        bad, step = came[bad]
        run.append(step)
    return len(came), [s for s in reversed(run) if s[1]] or None


def put(memory, place, value):
    return memory[:place] + (value,) + memory[place + 1:]


def placements():
    for size in range(5):
        yield from combinations(GAPS, size)


if __name__ == "__main__":
    if "--json" in sys.argv:
        print(json.dumps({"+".join(f): dict(zip(("states", "run"), search(f))) for f in placements()}))
        sys.exit()
    for passes in (1, 2):
        for f in placements():
            n, run = search(f, passes)
            print(f"{passes} pass, fences {'+'.join(f) or 'none':24} {n:5} states  {'both inside' if run else 'safe'}")
    print("one order of memory:", search((), buffered=False)[1] or "safe")
    print("one order, turn stored before flag:", search((), swap=True, buffered=False)[1])
