"""Cuts the network at every moment of a commit, in every way, and lets both
sides finish.

Coordinator K and databases A, B, C commit one transaction. Everyone votes
yes and nobody crashes. Before the cut no timeout fires. At the cut, messages
that cross it are lost, and those inside a side still arrive. Then each side
runs out its timeouts and does what its protocol says when it takes the other
side for dead:

  2pc    K without all votes aborts. Databases without K ask each other: one
         that has decided, or has not voted, settles it; otherwise they wait.
  3pc    K without all votes aborts; K without all acknowledgements commits
         (Bernstein, Hadzilacos and Goodman 1987, section 7.5). Databases
         without K commit if one of them is ready or committed, else abort.
  paxos  Paxos Commit with an acceptor in each database, so F = 1. A database
         sends its vote to all three acceptors. An acceptor that has stored
         all three tells K. A side with two acceptors finishes every vote:
         yes if one of its acceptors stored it, otherwise abort. Both of its
         acceptors must store that first (test_takeover.py says why), which
         they can, because no message inside a side is lost.

Outcome of a side: commit, abort or wait. It waits if some process there is
undecided. All orders of delivery are explored. `--json` prints the outcomes
for the fixed order that the figure draws (all messages of one kind, to or
from A, then B, then C).

Run:  python3 cuts.py
"""

import json
import sys
from collections import Counter

DBS = ("A", "B", "C")
SIDES = [frozenset(s) for s in ("K", "KA", "KB", "KC", "KAB", "KAC", "KBC")]


class World:
    """st: record of each process; votes: what K has heard; ready: databases
    that acknowledged; store: votes stored by each acceptor; full: acceptors
    that told K they have all three."""

    def __init__(self, proto):
        self.p = proto
        self.st = {"K": "ask", **{d: "new" for d in DBS}}
        self.votes, self.ready, self.full = set(), set(), set()
        self.store = {d: set() for d in DBS}
        self.net = [("K", d, "ask") for d in DBS]

    def copy(self):
        w = World(self.p)
        w.st = dict(self.st)
        w.votes, w.ready, w.full = set(self.votes), set(self.ready), set(self.full)
        w.store = {d: set(v) for d, v in self.store.items()}
        w.net = list(self.net)
        return w

    def key(self):
        return (tuple(self.st.values()), frozenset(self.votes), frozenset(self.ready), frozenset(self.full),
                tuple(frozenset(v) for v in self.store.values()), tuple(sorted(self.net)))

    def tell(self, kind):
        self.net += [("K", d, kind) for d in DBS]

    def keep(self, d, vote):
        self.store[d].add(vote)
        if len(self.store[d]) == 3:
            self.net.append((d, "K", "full"))

    def deliver(self, m):
        self.net.remove(m)
        src, dst, kind = m
        if kind == "ask":
            self.st[dst] = "yes"
            if self.p == "paxos":
                self.net += [(dst, d, "vote") for d in DBS if d != dst]
                self.keep(dst, dst)
            else:
                self.net.append((dst, "K", "yes"))
        elif kind == "yes":
            self.votes.add(src)
            if len(self.votes) == 3:
                self.st["K"] = "commit" if self.p == "2pc" else "ready"
                self.tell("commit" if self.p == "2pc" else "ready")
        elif kind == "ready":
            self.st[dst] = "ready"
            self.net.append((dst, "K", "ack"))
        elif kind == "ack":
            self.ready.add(src)
            if len(self.ready) == 3:
                self.st["K"] = "commit"
                self.tell("commit")
        elif kind == "vote":
            self.keep(dst, src)
        elif kind == "full":
            self.full.add(src)
            if len(self.full) == 2:
                self.st["K"] = "commit"
                self.tell("commit")
        elif kind == "commit":
            self.st[dst] = "commit"


def finish(world, side):
    """What `side` does when it can reach nobody else."""
    w = world.copy()
    w.net = [m for m in w.net if m[0] in side and m[1] in side]
    while w.net:
        w.deliver(w.net[0])
        w.net = [m for m in w.net if m[1] in side]
    dbs = [d for d in DBS if d in side]
    records = {w.st[p] for p in side}
    if "commit" in records:
        return "commit"
    if w.p == "2pc":
        return "abort" if "K" in side or "new" in records else "wait"
    if w.p == "3pc":
        return "commit" if "ready" in records else "abort"
    if len(dbs) >= 2:
        stored = set().union(*(w.store[d] for d in dbs))
        return "commit" if len(stored) == 3 else "abort"
    return "abort" if "new" in records else "wait"


def verdicts(w):
    everyone = frozenset("KABC")
    return [(finish(w, s), finish(w, everyone - s)) for s in SIDES]


def every_order(proto):
    start = World(proto)
    seen, todo = {start.key()}, [start]
    tally = Counter()
    while todo:
        w = todo.pop()
        for here, there in verdicts(w):
            pair = {here, there}
            tally["cuts"] += 1
            tally["disagree"] += pair == {"commit", "abort"}
            tally["a side waits"] += "wait" in pair
            tally["both wait"] += pair == {"wait"}
        for m in set(w.net):
            t = w.copy()
            t.deliver(m)
            if t.key() not in seen:
                seen.add(t.key())
                todo.append(t)
    return len(seen), tally


ORDER = {"2pc": ["ask", "yes", "commit"], "3pc": ["ask", "yes", "ready", "ack", "commit"],
         "paxos": ["ask", "vote", "full", "commit"]}


def fixed_order(proto):
    w = World(proto)
    out = [verdicts(w)]
    for kind in ORDER[proto]:
        for m in sorted(m for m in w.net if m[2] == kind):
            w.deliver(m)
            out.append(verdicts(w))
    assert not w.net
    return out


def main():
    if "--json" in sys.argv:
        print(json.dumps({p: fixed_order(p) for p in ORDER}))
        return
    print(f"{'protocol':9s}{'states':>8s}{'cuts':>9s}{'disagree':>10s}{'a side waits':>14s}{'both wait':>11s}")
    for p in ORDER:
        states, t = every_order(p)
        print(f"{p:9s}{states:8,}{t['cuts']:9,}{t['disagree']:10,}{t['a side waits']:14,}{t['both wait']:11,}")
    print("\nIn the figure's order:")
    for p in ORDER:
        pairs = [v for col in fixed_order(p) for v in col]
        print(f"{p:9s}{len(pairs):8d} cuts, {sum(set(v) == {'commit', 'abort'} for v in pairs)} disagree,"
              f" {sum('wait' in v for v in pairs)} with a side that waits")


if __name__ == "__main__":
    main()
