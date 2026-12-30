"""How much of each recorded log still cancels if the client does not wait
for the end, but sends every record once it is W operations old?

A sent record has left the log, as after a successful reintegration, so later
operations can no longer cancel it. The recordings carry no clock, so the wait
is counted in operations, where Coda's aging window is counted in seconds.

Usage: python3 waiting.py          writes waiting.json
"""
import json
import os

from cml import CML, load

HERE = os.path.dirname(os.path.abspath(__file__))
NAMES = ("edit", "build", "git", "pip")


def sent(ops, wait):
    """Which records go to the server, those left at the end included: a list
    of flags over the records that a log without cancelling would hold."""
    c, at, flags = CML(True), {}, []
    for i, op in enumerate(ops):
        while c.log and i - at[c.log[0].seq][0] >= wait:
            flags[at[c.log.pop(0).seq][1]] = 1
        first = len(flags)
        kinds = [op["op"]]
        if op.get("tfid") is not None:
            kinds.insert(0, "rmdir" if op["tdir"] else "remove")
        flags += [0] * len(kinds)
        c.apply(op)
        c.log = c.surviving()
        for r in c.log:
            if r.seq not in at:
                at[r.seq] = (i, first + kinds.index(r.op))
    for r in c.log:
        flags[at[r.seq][1]] = 1
    return flags


def in_log(ops):
    """Length of the log after each operation, nothing sent meanwhile."""
    c, out = CML(True), []
    for op in ops:
        c.apply(op)
        c.log = c.surviving()
        out.append(len(c.log))
    return out


def runs(flags):
    """Lengths of the stretches of equal flags, a stretch of 1s first."""
    out, now = [0], 1
    for f in flags:
        if f != now:
            out.append(0)
            now = f
        out[-1] += 1
    return out


WAITS = [0, 2, 3, 5, 8, 12, 20, 30, 50, 80, 120, 200, 3000]

if __name__ == "__main__":
    result = {"waits": WAITS, "logs": {}}
    for name in NAMES:
        ops = load(f"{HERE}/ops/{name}-1.ops.jsonl.gz")
        flags = [sent(ops, w) for w in WAITS]
        result["logs"][name] = {"records": len(flags[0]), "sent": [sum(f) for f in flags], "runs": [runs(f) for f in flags]}
        print(name, len(flags[0]), dict(zip(WAITS, result["logs"][name]["sent"])), "longest log", max(in_log(ops)))
    with open(f"{HERE}/waiting.json", "w") as f:
        json.dump(result, f, separators=(",", ":"))
