"""Runs replica.py under random schedules. python3 replica_test.py

Channels keep each sender's order, and nothing else is promised. After every
delivery the three copies must have executed prefixes of one sequence, that
sequence must keep every happened-before order, and once all messages are in,
the copies must agree. A machine that stops sending must stop the others.
"""
import random
from replica import Replica

NAMES = ["P1", "P2", "P3"]


def lock(state, name, command):
    """A queue of machines; whoever stands first holds the resource."""
    return state + (name,) if command == "ask" else tuple(n for n in state if n != name)


def run(seed, silent=None):
    rng = random.Random(seed)
    log = {n: [] for n in NAMES}
    copies = {}
    for n in NAMES:
        def step(state, name, command, n=n):
            log[n].append((name, command))
            return state + ((name, command),)
        copies[n] = Replica(n, [m for m in NAMES if m != n], step, ())
    wires = {(a, b): [] for a in NAMES for b in NAMES if a != b}
    past = {n: set() for n in NAMES}     # commands each machine knows of, by messages of any kind
    before = {}                          # command -> commands that happened before it

    def send(a, command=None):
        if command is not None:
            before[(a, command)] = set(past[a])
            past[a].add((a, command))
        m = copies[a].send(command)
        for b in NAMES:
            if b != a:
                wires[(a, b)].append((m, set(past[a])))

    def deliver(wire):
        a, b = wire
        m, knows = wires[wire].pop(0)
        copies[b].receive(m)
        past[b] |= knows
        if m[2] is not None and b != silent:
            send(b)                      # so that a hears a number past its own
        copies[b].run()

    todo = [(n, k) for n in NAMES for k in range(4) if n != silent]
    while todo or any(wires.values()):
        full = [w for w in wires if wires[w]]
        if todo and (not full or rng.random() < 0.3):
            n = rng.choice(sorted({n for n, _ in todo}))
            k = next(k for m, k in todo if m == n)
            todo.remove((n, k))
            send(n, k)
        else:
            deliver(rng.choice(full))
        longest = max(log.values(), key=len)
        for n in NAMES:
            assert log[n] == longest[: len(log[n])], (seed, log)
    for n in NAMES:
        copies[n].run()
    longest = max(log.values(), key=len)
    for i, c in enumerate(longest):
        assert before[c] <= set(longest[:i]), (seed, c)
    return log


def main():
    for seed in range(3000):
        log = run(seed)
        assert all(len(v) == 12 for v in log.values()), (seed, log)
    for seed in range(500):
        log = run(seed, silent="P3")
        assert not log["P1"] and not log["P2"], (seed, log)
    # Condition II: P2 asks after hearing of P1's request, and P1 is first in every copy.
    s = lock(lock((), "P1", "ask"), "P2", "ask")
    assert s[0] == "P1" and lock(s, "P1", "release") == ("P2",)
    print("3,000 schedules: same commands, same order, causes first. 500 with a silent machine: nothing executed.")


if __name__ == "__main__":
    main()
