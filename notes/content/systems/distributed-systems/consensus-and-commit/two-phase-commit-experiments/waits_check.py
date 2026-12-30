"""Which log records of two-phase commit must be on disk before the next step?

One coordinator (C) and two participants (R, E). Each of six kinds of record
is either forced (the writer waits for the disk) or lazy (a crash may lose it).
A coordinator that finds no record of a transaction answers "presume".
For all 2 x 64 settings this explores every order of deliveries, crashes,
restarts, timeouts and late disk writes, with at most two crashes, and looks
for a state in which the transaction has both committed and aborted somewhere.

This is the reference for the figure on the page, which has its own,
separately written search. Run:  python3 waits_check.py > waits.txt
"""
import itertools
import json
import sys
from collections import namedtuple

KINDS = ["list", "yes", "commit C", "abort C", "commit P", "abort P"]

# log: records on disk. buf: records written but not yet on disk.
Node = namedtuple("Node", "up role log buf")
World = namedtuple("World", "c r e votes acks net crashes said")


def write(node, rec, force):
    if force:
        return node._replace(log=node.log + node.buf + (rec,), buf=())
    return node._replace(buf=node.buf + (rec,))


def successors(w, forced, presume):
    names = {"R": "r", "E": "e"}
    send = lambda w, *ms: w._replace(net=w.net | set(ms))
    say = lambda w, what: w._replace(said=w.said | {what})

    def decide(w, what, first=True):
        c = w.c
        if first:
            c = write(c, what, forced[f"{what} C"])
        w = w._replace(c=c._replace(role=what), acks=frozenset())
        return say(send(w, ("C", "R", what), ("C", "E", what)), what)

    # The disk catches up.
    for f in ("c", "r", "e"):
        n = getattr(w, f)
        if n.up and n.buf:
            yield w._replace(**{f: n._replace(log=n.log + n.buf, buf=())})

    # Coordinator, on its own.
    if w.c.up and w.c.role == "idle":
        c = write(w.c, "list", forced["list"])._replace(role="voting")
        yield send(w._replace(c=c), ("C", "R", "prepare"), ("C", "E", "prepare"))
    if w.c.up and w.c.role == "voting":
        yield decide(w, "abort")
    if w.crashes < 2 and w.c.up and w.c.role != "idle":
        yield w._replace(c=Node(False, "down", w.c.log, ()), crashes=w.crashes + 1,
                         votes=frozenset(), acks=frozenset())
    if not w.c.up:
        up = w._replace(c=Node(True, "forgot", w.c.log, ()))
        if "end" in w.c.log:
            yield up
        elif "commit" in w.c.log:
            yield decide(up, "commit", first=False)
        elif "abort" in w.c.log:
            yield decide(up, "abort", first=False)
        elif "list" in w.c.log:
            yield decide(up, "abort")
        else:
            yield up

    # Participants, on their own.
    for who, f in names.items():
        n = getattr(w, f)
        if n.up and n.role == "prepared":
            yield send(w, (who, "C", "ask"))
        if w.crashes < 2 and n.up:
            down = w._replace(**{f: Node(False, "down", n.log, ())}, crashes=w.crashes + 1)
            # Without a yes on disk its part of the work is gone for good.
            yield down if "yes" in n.log else say(down, "abort")
        if not n.up:
            role = next((r for r, k in (("committed", "commit"), ("aborted", "abort"), ("prepared", "yes")) if k in n.log), "aborted")
            yield w._replace(**{f: n._replace(up=True, role=role)})

    # A message arrives.
    for m in w.net:
        src, dst, what = m
        v = w._replace(net=w.net - {m})
        if dst == "C":
            if not w.c.up:
                continue
            if what in ("yes", "no"):
                if w.c.role != "voting":
                    yield v
                elif what == "no":
                    yield decide(v, "abort")
                else:
                    v = v._replace(votes=v.votes | {src})
                    yield decide(v, "commit") if len(v.votes) == 2 else v
            elif what == "ack":
                if w.c.role in ("commit", "abort"):
                    v = v._replace(acks=v.acks | {src})
                    if len(v.acks) == 2:
                        v = v._replace(c=write(v.c, "end", False)._replace(role="forgot"))
                yield v
            elif what == "ask":
                if w.c.role in ("commit", "abort"):
                    yield send(v, ("C", src, w.c.role))
                elif w.c.role == "forgot":
                    yield send(v, ("C", src, presume))
                else:
                    yield v
            continue
        f = names[dst]
        n = getattr(w, f)
        if not n.up:
            continue
        if what == "prepare":
            if n.role == "working":
                yield send(v._replace(**{f: write(n, "yes", forced["yes"])._replace(role="prepared")}), (dst, "C", "yes"))
                yield say(send(v._replace(**{f: n._replace(role="aborted")}), (dst, "C", "no")), "abort")
            else:
                yield send(v, (dst, "C", "no")) if n.role == "aborted" else v
        else:
            if n.role == "prepared":
                done = write(n, what, forced[f"{what} P"])._replace(role="committed" if what == "commit" else "aborted")
                v = say(v._replace(**{f: done}), what)
            elif n.role == "working":
                v = say(v._replace(**{f: n._replace(role="aborted")}), "abort")
            yield send(v, (dst, "C", "ack"))


def check(forced, presume):
    fresh = Node(True, "working", (), ())
    start = World(fresh._replace(role="idle"), fresh, fresh, frozenset(), frozenset(), frozenset(), 0, frozenset())
    seen, layer = {start}, [start]
    while layer:
        following = []
        for w in layer:
            for v in successors(w, forced, presume):
                if len(v.said) == 2:
                    return False, len(seen)
                if v not in seen:
                    seen.add(v)
                    following.append(v)
        layer = following
    return True, len(seen)


def main():
    out = {}
    for presume in ("abort", "commit"):
        safe = []
        for bits in itertools.product((0, 1), repeat=6):
            ok, states = check(dict(zip(KINDS, bits)), presume)
            out[f"{presume} {''.join(map(str, bits))}"] = ok
            if ok:
                safe.append((bits, states))
            print(presume, bits, ok, states, file=sys.stderr)
        # Keep those from which nothing more can be taken away.
        least = [(b, s) for b, s in safe if not any(o != b and all(x <= y for x, y in zip(o, b)) for o, _ in safe)]
        print(f'no record means {presume}: {len(safe)} of 64 settings are safe; least:')
        for bits, states in least:
            r = dict(zip(KINDS, bits))
            commit = r["list"] + 2 * r["yes"] + r["commit C"] + 2 * r["commit P"]
            abort = r["list"] + r["yes"] + r["abort C"] + r["abort P"]
            print(f"  force {', '.join(k for k in KINDS if r[k])}  ({states:,} states)")
            print(f"  forced writes: {commit} if both vote yes, {abort} if one votes no")
    with open("waits.json", "w") as f:
        json.dump(out, f, indent=0)


if __name__ == "__main__":
    main()
