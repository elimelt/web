"""Paxos as Paxos Made Simple derives it, and every state it can reach.

    python3 rules.py        proposals 1 to 3, 490,096 states, half a minute
    python3 rules.py 2      proposals 1 and 2, a second

A state is three sets, which only grow: the proposals issued, as (n, value);
the acceptances, as (acceptor, n, value); and the answers to prepare requests,
as (acceptor, n, report). Messages can be late, lost or doubled, so whatever
was sent may arrive at any later step, or never.
"""
import sys

ACCEPTORS = {1, 2, 3}
MAJORITIES = [{1, 2}, {1, 3}, {2, 3}]
NUMBERS = set(range(1, int((sys.argv + ["3"])[1]) + 1))
VALUES = "xy"
NOTHING = (0, "")


def steps(issued, accepted, answers):
    for a in ACCEPTORS:
        answered = [n for b, n, _ in answers if b == a]
        promised = max(answered, default=0)
        mine = [(n, v) for b, n, v in accepted if b == a]
        kept = max(mine, default=NOTHING)
        for n in NUMBERS:
            if n > promised:   # answer, and so promise
                new = {(a, n, kept)}
                yield issued, accepted, answers | new
        for n, v in issued:
            if n >= promised:  # accept: P1a
                new = {(a, n, v)}
                yield issued, accepted | new, answers
    for n in NUMBERS - {n for n, _ in issued}:
        for v in VALUES:
            if p2c(n, v, answers):  # issue: P2c
                yield issued | {(n, v)}, accepted, answers


def p2c(n, v, answers):
    for S in MAJORITIES:
        reports = [report for a, m, report in answers
                   if m == n and a in S]
        if len(reports) == len(S):
            top = max(reports)      # the highest number
            if top[1] in ("", v):   # "": none reported
                return True
    return False


def chosen(accepted):
    return {v for S in MAJORITIES for n in NUMBERS for v in VALUES
            if all((a, n, v) in accepted for a in S)}


def reach():
    start = (frozenset(),) * 3
    seen, todo = {start}, [start]
    while todo:
        for state in steps(*todo.pop()):
            if state not in seen:
                seen.add(state)
                todo.append(state)
    return seen


def too_strict(seen):
    """Is there a pair of answers that makes P2c forbid a value for no reason?

    For each pair of answers that some state holds for a proposal n not yet
    issued, and each value P2c then forbids, look for such a state with the
    same two answers where the other value is already chosen. Returns how many
    (answers, value) were looked at, and those with no such state.
    """
    forbidden, needed = set(), set()
    for issued, accepted, answers in seen:
        got = chosen(accepted)
        for n in NUMBERS - {n for n, _ in issued}:
            for S in MAJORITIES:
                pair = frozenset(t for t in answers if t[1] == n and t[0] in S)
                if len(pair) == 2:
                    top = max(report for _, _, report in pair)[1]
                    if top:
                        forbidden.add((pair, *set(VALUES) - {top}))
                        if top in got:
                            needed.add((pair, *set(VALUES) - {top}))
    return len(forbidden), forbidden - needed


if __name__ == "__main__":
    seen = reach()
    print(len(seen), "states")
    print(sum(len(chosen(accepted)) > 1 for _, accepted, _ in seen), "with two values chosen")
    looked, spare = too_strict(seen)
    print(looked, "times P2c forbids a value on two answers;", len(spare), "of them without need")
