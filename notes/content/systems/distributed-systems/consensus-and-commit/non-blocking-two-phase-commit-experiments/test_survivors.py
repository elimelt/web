"""Checks survivors.py against the message handlers of modelcheck.py.

survivors.py moves records directly, without messages. Here the same pasts
are found by sending every message in every order with the handlers of
modelcheck.py, and crashing any set of machines that includes K at any point.
Added to those handlers: a database may vote no, and K may give up on the
votes at any time. In 3PC, K stops waiting for a database once it is down.

Run:  python3 test_survivors.py
"""

import itertools

from modelcheck import Ctx, ThreePC, TwoPC, freeze, thaw
from survivors import THREE_PHASE, TWO_PHASE, may_decide, pasts

NAMES = {"wait": "ask", "pre": "ready", "working": "new", "uncertain": "yes",
         "committable": "ready", "commit": "commit", "abort": "abort"}


def by_messages(cls):
    """All (records, set of machines that are down) reachable with real messages."""
    proto = cls(3, 0)
    procs = proto.procs
    start = (tuple(freeze(proto.init(p)) for p in procs), tuple(sorted(proto.start())), frozenset())
    seen, todo = {start}, [start]
    while todo:
        locs, msgs, down = todo.pop()
        ctx = Ctx(proto, down, "crash")
        out = []

        def step(p, s, sent, left):
            new = list(locs)
            new[procs.index(p)] = freeze(s)
            keep = [m for m in list(left) + sent if m[1] not in down]
            out.append((tuple(new), tuple(sorted(keep)), down))

        for i, m in enumerate(msgs):
            src, dst, kind, body = m
            left = msgs[:i] + msgs[i + 1:]
            s = thaw(locs[procs.index(dst)])
            if dst == "C" and kind == "NO":
                if s["st"] == "wait":
                    s["st"] = "abort"
                    step(dst, s, [("C", q, "ABORT", ()) for q in proto.participants], left)
                else:
                    step(dst, s, [], left)
                continue
            if kind == "PREPARE" and s["st"] == "working":
                step(dst, {**s, "st": "abort"}, [(dst, "C", "NO", ())], left)
            new, sent = proto.on_msg(dst, s, src, kind, body, ctx)
            step(dst, new, sent, left)
        for p in procs:
            if p in down:
                continue
            s = thaw(locs[procs.index(p)])
            if p == "C" and s["st"] == "wait":  # gives up on the votes
                new, sent = proto.on_timeout(p, dict(s), ctx)
                step(p, new, sent, msgs)
            if p == "C" and s["st"] == "pre" and all(q in down for q in proto.participants if q not in s["acks"]):
                new, sent = proto.on_timeout(p, dict(s), ctx)
                step(p, new, sent, msgs)
            if p != "C" and s["st"] == "working":  # aborts before it is asked
                step(p, {**s, "st": "abort"}, [(p, "C", "NO", ())], msgs)
            keep = tuple(m for m in msgs if m[1] != p)
            out.append((locs, keep, down | {p}))
        for t in out:
            if t not in seen:
                seen.add(t)
                todo.append(t)
    return {(tuple(NAMES[thaw(l)["st"]] for l in locs), down) for locs, _, down in seen}, len(seen)


def late_message():
    """K crashes; B leads, aborts and crashes; K's old "get ready" then reaches C, which commits."""
    proto = ThreePC(2, 9)  # P1 is B, P2 is C
    s = {p: proto.init(p) for p in proto.procs}
    net = proto.start()

    def deliver(src, dst, kind, down=()):
        m = next(m for m in net if m[:3] == (src, dst, kind))
        net.remove(m)
        s[dst], sent = proto.on_msg(dst, s[dst], src, kind, m[3], Ctx(proto, frozenset(down), "detect"))
        net.extend(sent)

    def timeout(p, down):
        s[p], sent = proto.on_timeout(p, s[p], Ctx(proto, frozenset(down), "detect"))
        net.extend(sent)

    for p in ("P1", "P2"):
        deliver("C", p, "PREPARE")
        deliver(p, "C", "YES")
    timeout("P1", ["C"])
    deliver("P1", "P2", "STATE?", ["C"])
    deliver("P2", "P1", "STATE", ["C"])
    assert s["P1"]["st"] == "abort"
    deliver("C", "P2", "PRE-COMMIT", ["C", "P1"])
    timeout("P2", ["C", "P1"])
    assert s["P2"]["st"] == "commit"
    print("late message: B aborted, C committed")


def main():
    late_message()
    # B and C ready, K committed, and A, now down, has only voted yes: after a
    # restart A may not conclude from its yes that nobody has committed.
    assert ("commit", "yes", "ready", "ready") in pasts(THREE_PHASE, (2, 3))
    for cls, rules in ((TwoPC, TWO_PHASE), (ThreePC, THREE_PHASE)):
        reached, states = by_messages(cls)
        cases = 0
        for r in (1, 2, 3):
            for up in itertools.combinations((1, 2, 3), r):
                dead = frozenset("CP"[i > 0] + (str(i) if i else "") for i in range(4) if i not in up)
                sent = {rec for rec, down in reached if down == dead}
                mine = pasts(rules, up)
                assert sent == mine, (cls.__name__, up, sent ^ mine)
                for known in {tuple(rec[i] for i in up) for rec in mine}:
                    may_decide(rules, dict(zip(up, known)))
                    cases += 1
        print(f"{cls.__name__}: {states:,} states with messages; same pasts for all 7 groups of survivors, {cases} sets of records")


if __name__ == "__main__":
    main()
