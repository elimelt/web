"""Breadth-first model check of single-decree Paxos with switchable rules.

Independent reference for the PaxosRuleBreaker figure (written apart from its
TypeScript model). Configuration: proposers P1 and P2, acceptors A1..A3,
ballots 1..3, values a and b. Messages are never removed from the network, so
any message may be received at any later time, more than once, or never
(loss, duplication and reordering). A prepare request carries no state, so
every prepare is treated as already sent.

Rules (each can be switched off):
  promise   P1a: an acceptor accepts (n, v) only if it has not promised a
            ballot above n.
  p2c       P2c: a proposer adopts a value reported in its phase-1 quorum.
  highest   P2c(b): it adopts the value of the highest-numbered report.
  majority  quorums are majorities (2 of 3); off: a single acceptor.
  unique    each ballot belongs to one proposer (P1: 1, 3; P2: 2); off:
            either proposer may use any ballot.

Writes fixture.json: for each rule setting, the length of the shortest run
that chooses two values (or null), the number of distinct states reachable in
at most that many steps (with no violation: every reachable state), and one
such run as a list of actions.

    python3 check.py 3 > fixture.json

With four ballots the all-rules state space has 7.5 million states, too many
to explore in a page, so the figure uses three.
"""
import itertools
import json
import sys
from collections import deque

A = 3
P = 2
B = int(sys.argv[1]) if len(sys.argv) > 1 else 3
V = 2
RULES = ["promise", "p2c", "highest", "majority", "unique"]


def owner(b):
    return (b - 1) % 2


def run(rules):
    q = 2 if rules["majority"] else 1
    quorums = [c for k in range(q, A + 1) for c in itertools.combinations(range(A), k)]
    slots = [(p, b) for b in range(1, B + 1) for p in range(P) if (not rules["unique"]) or p == owner(b)]
    # state: (acc, prom, two_a, accepted)
    # acc: tuple per acceptor of (maxBal, maxVBal, maxVal) with maxVal -1 for none
    # prom: tuple of A*B entries, None or (vbal, val)
    # two_a: tuple per slot of value or -1
    # accepted: frozenset of (a, b, v)
    init = (tuple((0, 0, -1) for _ in range(A)), tuple([None] * (A * B)), tuple([-1] * len(slots)), frozenset())

    def chosen(acc_set):
        vals = set()
        for b in range(1, B + 1):
            for v in range(V):
                for Q in quorums:
                    if all((a, b, v) in acc_set for a in Q):
                        vals.add(v)
        return vals

    def successors(s):
        acc, prom, two_a, accepted = s
        out = []
        # Phase 1b: acceptor a answers prepare(b).
        for a in range(A):
            mb, vb, vv = acc[a]
            for b in range(1, B + 1):
                if b > mb:
                    nacc = list(acc)
                    nacc[a] = (b, vb, vv)
                    nprom = list(prom)
                    nprom[a * B + b - 1] = (vb, vv)
                    out.append((("1b", a, b), (tuple(nacc), tuple(nprom), two_a, accepted)))
        # Phase 2a: proposer p sends accept(b, v) using quorum Q of promises for b.
        for i, (p, b) in enumerate(slots):
            if two_a[i] != -1:
                continue
            for v in range(V):
                ok = False
                for Q in quorums:
                    reps = [prom[a * B + b - 1] for a in Q]
                    if any(r is None for r in reps):
                        continue
                    reported = [r for r in reps if r[1] != -1]
                    if not reported or not rules["p2c"]:
                        ok = True
                    elif rules["highest"]:
                        top = max(r[0] for r in reported)
                        if any(r[0] == top and r[1] == v for r in reported):
                            ok = True
                    elif any(r[1] == v for r in reported):
                        ok = True
                    if ok:
                        break
                if ok:
                    n2 = list(two_a)
                    n2[i] = v
                    out.append((("2a", p, b, v), (acc, prom, tuple(n2), accepted)))
        # Phase 2b: acceptor a accepts (b, v) from some sent accept request.
        sent = set()
        for i, (p, b) in enumerate(slots):
            if two_a[i] != -1:
                sent.add((b, two_a[i]))
        for a in range(A):
            mb, vb, vv = acc[a]
            for (b, v) in sorted(sent):
                if rules["promise"] and b < mb:
                    continue
                nacc = list(acc)
                # The acceptor remembers its highest-numbered acceptance; with
                # P1a off it can accept below it, which leaves that unchanged.
                nacc[a] = (max(mb, b), b, v) if b >= vb else (max(mb, b), vb, vv)
                if (a, b, v) in accepted and nacc[a] == acc[a]:
                    continue
                out.append((("2b", a, b, v), (tuple(nacc), prom, two_a, accepted | {(a, b, v)})))
        return out

    # Level by level, so that the counts do not depend on the order in which
    # successors are generated: stop after the first level that holds a state
    # with two chosen values, and report every state within that many steps.
    seen = {init: None}
    level = [init]
    d = 0
    bad = None
    while level:
        bad = next((s for s in level if len(chosen(s[3])) > 1), None)
        if bad is not None:
            break
        nxt = []
        for s in level:
            for act, t in successors(s):
                if t not in seen:
                    seen[t] = (s, act)
                    nxt.append(t)
        level = nxt
        d += 1
    trace = None
    if bad is not None:
        trace = []
        s = bad
        while seen[s] is not None:
            prev, act = seen[s]
            trace.append(list(act))
            s = prev
        trace.reverse()
    return {"states": len(seen), "shortest": None if bad is None else d, "trace": trace}


def main():
    settings = [{r: True for r in RULES}]
    for r in RULES:
        d = {k: True for k in RULES}
        d[r] = False
        settings.append(d)
    out = []
    for rules in settings:
        res = run(rules)
        off = [r for r in RULES if not rules[r]]
        print(off, res["states"], res["shortest"], file=sys.stderr)
        out.append({"off": off, **res})
    json.dump(out, sys.stdout, indent=1)


if __name__ == "__main__":
    main()
