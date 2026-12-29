"""Replay the four programs of orders.py with two_phase.Locks and compare every
order with what MySQL did: which statements waited and until when, who was
sacrificed to a deadlock, what was read, and the rows left at the end.

  python3 two_phase_test.py orders.json
"""
import json, sys
from two_phase import Locks

START = {"oncall": {"alice": 1, "bob": 1}, "counter": {"n": 100},
         "transfer": {"a": 50, "b": 50}, "booking": {}}


def ops(kind, who, items_only):
    """Each step: a list of (mode, item) and a function that does it."""
    me = {"A": "alice", "B": "bob"}[who]
    if kind == "oncall":
        yield [("read", "alice"), ("read", "bob")], lambda d, r: [k for k in d if d[k]]
        yield (lambda r: [("write", me)] if len(r[0]) >= 2 else []), lambda d, r: d.update({me: 0}) if len(r[0]) >= 2 else None
    elif kind == "counter":
        yield [("read", "n")], lambda d, r: [d["n"]]
        yield [("write", "n")], lambda d, r: d.update(n=r[0][0] + 1)
    elif kind == "booking":
        # What a read of "room 1 at 9" locks: the rows found, or the hour itself.
        yield (lambda r: "rows" if items_only else [("read", "hour 9")]), lambda d, r: [11 if k == "alice" else 12 for k in d]
        yield (lambda r: [] if r[0] else [("write", "row " + me if items_only else "hour 9")]), lambda d, r: None if r[0] else d.update({me: 1})
    elif who == "A":
        yield [("write", "a")], lambda d, r: d.update(a=d["a"] - 40)
        yield [("write", "b")], lambda d, r: d.update(b=d["b"] + 40)
    else:
        yield [("read", "a")], lambda d, r: [d["a"]]
        yield [("read", "b")], lambda d, r: [d["b"]]
    yield "commit", None


def replay(kind, order, items_only=False):
    locks, data = Locks(), dict(START[kind])
    prog = {w: list(ops(kind, w, items_only)) for w in "AB"}
    reads, undo, dead = {"A": [], "B": []}, {"A": dict(data), "B": dict(data)}, set()
    at, steps, queue = {"A": 0, "B": 0}, [], {"A": [], "B": []}

    def attempt(w, rec, need, do):
        """True when the step is over, one way or the other."""
        if w in dead:
            return True
        if need == "commit":
            locks.finish(w)
            return True
        if callable(need): need = need(reads[w])
        if need == "rows":  # rows of the hour that exist now, committed or not
            need = [("read", "row " + k) for k in data]
        for mode, item in need:
            got = locks.acquire(w, item, mode)
            if got == "deadlock":
                rec["error"] = "1213"
                dead.add(w)
                for k in {i for i, h in locks.held.items() if h.get(w) == "write"}:  # undo its writes
                    k = k.removeprefix("row ")
                    if k in undo[w]: data[k] = undo[w][k]
                locks.finish(w)
                return True
            if got == "wait":
                return False
        before = dict(data)
        out = do(data, reads[w])
        if out is not None:
            reads[w].append(out); rec["rows"] = out
        else:
            undo[w].update({k: before[k] for k in before if before[k] != data.get(k)})
        return True

    def drain(j):
        moved = True
        while moved:
            moved = False
            for w in "AB":
                while queue[w]:
                    rec, need, do = queue[w][0]
                    if not attempt(w, rec, need, do): break
                    if rec["waited"]: rec["until"] = j
                    queue[w].pop(0); moved = True

    for j, w in enumerate(order):
        need, do = prog[w][at[w]]; at[w] += 1
        rec = {"who": w, "waited": False}
        steps.append(rec); queue[w].append((rec, need, do))
        drain(j)
        rec["waited"] = any(q[0] is rec for q in queue[w])
    assert not queue["A"] and not queue["B"]
    return steps, data


def compare(runs, orders, kind, key, items_only=False):
    same = 0
    for order, real in zip(orders, runs[key]):
        steps, data = replay(kind, order, items_only)
        theirs = [{k: s[k] for k in ("who", "waited", "until", "error", "rows") if k in s} for s in real["steps"]]
        ok = steps == theirs and {k: v for k, v in data.items()} == dict(map(tuple, real["final"]))
        same += ok
        if not ok: print("differs", key, order, "\n  ours  ", steps, data, "\n  theirs", theirs, real["final"])
    print(f"{key}: {same} of {len(orders)} orders alike")
    return same == len(orders)


def finished_is_forgotten():
    """Whoever has finished is in nobody's way, even before the others ask again."""
    locks = Locks()
    assert locks.acquire("A", "x", "write") == "granted"
    assert locks.acquire("B", "y", "write") == "granted"
    assert locks.acquire("A", "y", "write") == "wait"
    locks.finish("B")
    assert locks.acquire("B", "x", "write") == "wait"
    assert locks.acquire("A", "y", "write") == "granted"


if __name__ == "__main__":
    finished_is_forgotten()
    d = json.load(open(sys.argv[1]))
    good = [compare(d["runs"], d["orders"], k, f"{k}/mysql/SERIALIZABLE") for k in START]
    # Locking only rows that exist is what READ COMMITTED with FOR UPDATE does.
    good.append(compare(d["runs"], d["orders"], "booking", "booking+lock/mysql/READ COMMITTED", True))
    sys.exit(not all(good))
