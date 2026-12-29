"""Independent reference for the note's stage chart: any depth, and a branch.

    python3 loop_reference.py FIXTURE.json

Moves instructions through a pipeline one cycle at a time. The pipeline has
`front` stages from fetch to decode, one execute stage, `mem` memory stages and
write back, with forwarding to the start of execute. Fetch waits after a branch
until the cycle in which the branch has executed. The figure's model computes
the same start cycles in closed form. With front = 2 and mem = 1 this must agree
with pipeline_reference.py, which is checked on 400 random programs.
"""
import json
import random
import sys

from pipeline_reference import random_prog, simulate


def run(prog, front, mem):
    """prog: list of (kind, rd or None, [srcs]), kind in alu, load, branch.
    Returns for each instruction the cycle in which it enters each stage."""
    depth = front + mem + 2
    stage = [None] * depth
    entered = [[] for _ in prog]
    pc = cycle = 0
    waiting = False  # for a branch to execute
    while pc < len(prog) or any(s is not None for s in stage):
        cycle += 1
        if stage[0] is None and pc < len(prog) and not waiting:
            stage[0] = pc
            entered[pc].append(cycle)
            waiting = prog[pc][0] == "branch"
            pc += 1
        d = stage[front - 1]  # in decode
        go = True
        if d is not None:
            for r in prog[d][2]:
                # nearest older writer of r that is still in execute or memory
                for s in range(front, front + 1 + mem):
                    p = stage[s]
                    if p is not None and prog[p][1] == r:
                        done = front + mem if prog[p][0] == "load" else front
                        go &= s >= done
                        break
        x = stage[front]
        if x is not None and prog[x][0] == "branch":
            waiting = False
        # advance from the back; whoever is blocked stays
        for s in range(depth - 1, -1, -1):
            i = stage[s]
            if i is None:
                continue
            if s == depth - 1:
                stage[s] = None
            elif stage[s + 1] is None and (s != front - 1 or go):
                stage[s + 1], stage[s] = i, None
                entered[i].append(cycle + 1)
    return entered


def sum_loop(place):
    lw, addi, add = ("load", 13, [10]), ("alu", 10, [10]), ("alu", 12, [13, 12])
    body = [lw, add]
    body.insert(place, addi)
    return body + [("branch", None, [10, 11])] + body[:1]


def main(out):
    rng = random.Random(4)
    for _ in range(400):
        ins = random_prog(rng)
        old = [((i["rd"] or None), i["srcs"], i["op"] == "lw") for i in ins]
        new = [("load" if i["op"] == "lw" else "alu", i["rd"] or None, [r for r in i["srcs"] if r]) for i in ins]
        assert simulate(old, True, True)[0] == [e[2] for e in run(new, 2, 1)]
    loops = [
        dict(place=p, front=f, mem=m, entered=run(sum_loop(p), f, m))
        for p in range(3) for f in range(2, 17) for m in range(1, 4)
    ]
    rng = random.Random(5)
    progs = []
    for _ in range(150):
        prog = []
        for _ in range(rng.randint(2, 9)):
            kind = rng.choice(["alu", "alu", "load", "branch"])
            rd = None if kind == "branch" else rng.randint(1, 4)
            prog.append((kind, rd, [rng.randint(1, 4) for _ in range(rng.randint(0, 2))]))
        f, m = rng.randint(2, 8), rng.randint(1, 4)
        progs.append(dict(prog=prog, front=f, mem=m, entered=run(prog, f, m)))
    with open(out, "w") as fh:
        json.dump(dict(loops=loops, programs=progs), fh, separators=(",", ":"))
    print("400 programs agree;", len(loops), "loops,", len(progs), "programs written")


if __name__ == "__main__":
    main(sys.argv[1])
