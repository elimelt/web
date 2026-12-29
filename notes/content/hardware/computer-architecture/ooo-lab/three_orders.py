#!/usr/bin/env python3
"""Reference for the loop figures of the out-of-order note.

One small core, three rules for when a waiting instruction may start:
  listing  in program order
  names    out of order, but a register name has one place: a writer waits
           until older readers of that name have started and the older
           writer has finished
  values   renamed: only the values it reads

Rules listing and values are checked against ooo_reference.py, which was
written separately. The result is the fixture that the figure's own model is
compared with, plus the numbers printed in the note.

Usage: python3 three_orders.py three_orders.json
"""

import json
import random
import sys

from ooo_reference import LAT, random_prog, run, srcs

MISS = 10


def sim(prog, rule, width=2, window=16, miss=MISS):
    n = len(prog)
    lat = [miss if i.get("miss") else LAT[i["op"]] for i in prog]
    enter, start, ready, leave = ([None] * n for _ in range(4))
    makers, last = [], {}
    for j, ins in enumerate(prog):
        makers.append([last[r] for r in srcs(ins) if r and r in last])
        if ins["rd"]:
            last[ins["rd"]] = j

    def done(o, now):
        return ready[o] is not None and ready[o] <= now

    def name_free(j, now):
        r = prog[j]["rd"]
        return not r or all(
            (r not in srcs(prog[o]) or start[o] is not None)
            and (prog[o]["rd"] != r or done(o, now))
            for o in range(j)
        )

    inside, nxt, now = [], 0, 0
    while nxt < n or inside:
        for _ in range(width):
            if inside and done(inside[0], now):
                leave[inside.pop(0)] = now
        started = 0
        for j in inside:
            if start[j] is not None:
                continue
            ok = (
                started < width
                and enter[j] < now
                and all(done(p, now) for p in makers[j])
                and (rule != "names" or name_free(j, now))
            )
            if ok:
                start[j], ready[j] = now, now + lat[j]
                started += 1
            elif rule == "listing" or started == width:
                break
        for _ in range(width):
            if nxt < n and len(inside) < window:
                enter[nxt] = now
                inside.append(nxt)
                nxt += 1
        now += 1
    return dict(cycles=now, enter=enter, start=start, ready=ready, leave=leave)


def op(name, rd, a, b=0, **k):
    return dict(op=name, rd=rd, rs1=a, rs2=b, **k)


# x1 loaded value, x2 pointer, x3 sum, x4 end, x5 a second pointer. The
# branch reads two registers, writes none, and is always guessed right.
LOOPS = {
    "records": [op("ld", 1, 2, miss=True), op("addi", 2, 2), op("add", 3, 1, 3), op("sub", 0, 2, 4)],
    "list": [op("ld", 2, 2, miss=True), op("addi", 3, 3), op("sub", 0, 2, 0)],
    "lists": [op("ld", 2, 2, miss=True), op("ld", 5, 5, miss=True), op("addi", 3, 3), op("sub", 0, 2, 0)],
}


def per_turn(loop, width, window):
    """Cycles a turn costs once the loop is under way."""
    a, b = (sim(LOOPS[loop] * n, "values", width, window)["cycles"] for n in (200, 400))
    return (b - a) / 200


def main():
    rng = random.Random(20261229)
    cases = []
    for k in range(1200):
        prog = [{a: b for a, b in i.items() if a != "fault"} for i in random_prog(rng)]
        width, window = rng.randint(1, 4), rng.randint(1, 16)
        got = {r: sim(prog, r, width, window) for r in ("listing", "names", "values")}
        cfg = dict(width=width, robSize=window, physRegs=99, missLatency=MISS)
        for rule in ("listing", "values"):
            other = run(prog, {**cfg, "inOrder": rule == "listing"}, 10_000)
            for mine, theirs in (("cycles",) * 2, ("start", "issue"), ("ready", "ready"), ("leave", "commit")):
                assert got[rule][mine] == other[theirs], (k, rule, mine)
        if k < 60:
            cases.append(dict(prog=prog, width=width, window=window, want=got))

    loops = {
        name: [
            dict(rule=r, width=w, window=n, want=sim(body * 4, r, w, n))
            for r in ("listing", "names", "values")
            for w in (2, 4)
            for n in range(1, 17)
        ]
        for name, body in LOOPS.items()
    }

    # The load of turn three faults.
    prog = [dict(i) for i in LOOPS["records"] * 4]
    prog[8]["fault"] = True
    f = run(prog, dict(width=2, robSize=16, physRegs=99, missLatency=MISS, inOrder=False))
    fault = {k: f[k] for k in ("issue", "ready", "commit", "trap")}

    table = {
        name: {f"{w},{n}": per_turn(name, w, n) for w, n in ((2, 16), (2, 64), (4, 16), (4, 64), (8, 512))}
        for name in LOOPS
    }
    json.dump(dict(cases=cases, loops=loops, fault=fault, per_turn=table), open(sys.argv[1], "w"), separators=(",", ":"))
    for r in ("listing", "names", "values"):
        print("records,", r, [sim(LOOPS["records"] * 4, r, window=n)["cycles"] for n in (16, 13, 12, 8, 5, 4)], "cycles at windows 16 13 12 8 5 4")
    print("fault in turn three:", fault)
    print("cycles per turn, by width,window:", json.dumps(table, indent=1))


if __name__ == "__main__":
    main()
