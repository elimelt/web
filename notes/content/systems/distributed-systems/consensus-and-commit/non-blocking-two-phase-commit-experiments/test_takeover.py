"""May a machine that takes over Paxos Commit act on a vote it has found?

One vote, A's yes, and three acceptors. A sent its yes to all three; each copy
may arrive at any time or never. K counts the vote once it knows of two stored
copies. Two other machines may take over, once each, with a higher number: they
get a promise from any two acceptors, and then follow one of two rules.

  shortcut  a yes found on either disk counts as decided at once; only a
            missing vote is replaced by an abort stored on two disks
  full      whatever was found, or an abort if nothing was, is stored on two
            disks before it counts

A crash is a machine that takes no further step, so trying every order of steps
and stopping anywhere covers every crash. Disks survive.

Run:  python3 test_takeover.py
"""

from collections import deque

ACCEPTORS = range(3)
PAIRS = ((0, 1), (0, 2), (1, 2))


def search(rule):
    """Number of states, and one history that ends in two answers, if any."""
    # acceptor: (highest number promised, number stored under, value stored)
    # taking over: (acceptors that promised with what they held, value proposed,
    #               acceptors that have stored it)
    start = (((0, -1, None),) * 3, frozenset(), ((), None, ()), ((), None, ()), frozenset())
    came_from, todo = {start: None}, deque([start])
    while todo:
        state = todo.popleft()
        disks, k_heard, *leaders, answers = state
        if len(answers) == 2:
            history = []
            while came_from[state]:
                state, step = came_from[state]
                history.append(step)
            return len(came_from), history[::-1]

        def go(step, disks=disks, k_heard=k_heard, leaders=leaders, answers=answers):
            t = (disks, k_heard, *leaders, answers)
            if t not in came_from:
                came_from[t] = (state, step)
                todo.append(t)

        def put(a, new):
            return disks[:a] + (new,) + disks[a + 1:]

        for a in ACCEPTORS:
            promised, number, value = disks[a]
            if promised == 0 and number < 0:
                go(f"acceptor {a} stores A's yes", disks=put(a, (0, 0, "yes")), k_heard=k_heard | {a})
        if len(k_heard) >= 2:
            go("K commits", answers=answers | {"yes"})
        for i, (promises, proposed, stored) in enumerate(leaders):
            n = i + 1

            def me(new):
                return [new if j == i else x for j, x in enumerate(leaders)]

            if proposed is None:
                for a in ACCEPTORS:
                    if a not in {p[0] for p in promises} and disks[a][0] < n:
                        found = tuple(sorted(promises + ((a, disks[a][1], disks[a][2] or ""),)))
                        go(f"acceptor {a} promises {n}", disks=put(a, (n,) + disks[a][1:]), leaders=me((found, None, ())))
                if len(promises) >= 2:
                    _, number, value = max(promises, key=lambda p: p[1])
                    if rule == "shortcut" and value == "yes":
                        go(f"{n} finds a yes and commits", answers=answers | {"yes"})
                    else:
                        go(f"{n} proposes {value or 'abort'}", leaders=me((promises, value or "abort", ())))
            else:
                for a in ACCEPTORS:
                    if disks[a][0] <= n and disks[a][1] < n:
                        go(f"acceptor {a} stores {proposed} for {n}", disks=put(a, (n, n, proposed)),
                           leaders=me((promises, proposed, tuple(sorted(stored + (a,))))))
                if len(stored) >= 2:
                    go(f"{n} announces {proposed}", answers=answers | {proposed})
    return len(came_from), None


def main():
    states, history = search("shortcut")
    assert history
    print(f"shortcut: two answers after {len(history)} steps:")
    print("".join(f"  {step}\n" for step in history), end="")
    states, history = search("full")
    assert history is None
    print(f"full: {states:,} states, never two answers")


if __name__ == "__main__":
    main()
