"""Independent reference for the hazard-diagram figure.

A cycle-by-cycle simulation of the five-stage in-order pipeline: each cycle the
hazard unit looks at the instruction in ID and the instructions ahead of it in
EX, MEM and WB, then either advances every latch or holds IF and ID and puts a
bubble into EX. The figure's model instead computes each instruction's EX
cycle in closed form. Run it to write the test fixture:

    python3 pipeline_reference.py ../../../../quartz-site/plugins/mdx/test/hazard-diagram.fixture.json
"""
import json
import random
import sys


def simulate(prog, exmem, memwb):
    """prog: list of (rd or None, [srcs], is_load). Returns (EX cycle of each instruction, total cycles)."""
    n = len(prog)
    IF = ID = EX = MEM = WB = None  # instruction indices in each stage
    fetch = 0
    ex_cycle = [None] * n
    cycle = 0
    done = 0
    while done < n:
        cycle += 1
        # fill IF if empty
        if IF is None and fetch < n:
            IF = fetch
            fetch += 1
        if EX is not None:
            ex_cycle[EX] = cycle
        if WB is not None:
            done += 1
            last_wb = cycle
        # decide whether the instruction in ID may enter EX next cycle
        stall = False
        if ID is not None:
            rd_of = lambda i: prog[i][0] if i is not None else None
            for r in prog[ID][1]:
                if r == 0:
                    continue
                # newest older producer still in flight: EX, then MEM, then WB
                if EX is not None and rd_of(EX) == r:
                    if prog[EX][2] or not exmem:
                        stall = True
                elif MEM is not None and rd_of(MEM) == r:
                    if not memwb:
                        stall = True
                # a producer in WB writes in the first half; ID reads in the second
        # advance the latches
        WB, MEM = MEM, EX
        if stall:
            EX = None
        else:
            EX, ID, IF = ID, IF, None
    return ex_cycle, last_wb


def text(ins):
    op, rd, srcs = ins["op"], ins["rd"], ins["srcs"]
    if op == "add":
        return f"add x{rd}, x{srcs[0]}, x{srcs[1]}"
    if op == "addi":
        return f"addi x{rd}, x{srcs[0]}, 1"
    if op == "lw":
        return f"lw x{rd}, 0(x{srcs[0]})"
    if op == "sw":
        return f"sw x{srcs[1]}, 0(x{srcs[0]})"
    if op == "lui":
        return f"lui x{rd}, 1"
    return "nop"


def random_prog(rng):
    prog = []
    for _ in range(rng.randint(1, 10)):
        op = rng.choice(["add", "add", "addi", "lw", "lw", "sw", "lui", "nop"])
        r = lambda: rng.choice([0, 1, 2, 3, 4, 5])
        if op == "add":
            ins = dict(op=op, rd=r(), srcs=[r(), r()])
        elif op in ("addi", "lw"):
            ins = dict(op=op, rd=r(), srcs=[r()])
        elif op == "sw":
            ins = dict(op=op, rd=None, srcs=[r(), r()])
        elif op == "lui":
            ins = dict(op=op, rd=r(), srcs=[])
        else:
            ins = dict(op=op, rd=None, srcs=[])
        prog.append(ins)
    return prog


def main(out):
    rng = random.Random(4)
    cases = []
    for _ in range(400):
        prog = random_prog(rng)
        sim_prog = [((i["rd"] or None), i["srcs"], i["op"] == "lw") for i in prog]
        res = {}
        for exmem in (True, False):
            for memwb in (True, False):
                ex, cycles = simulate(sim_prog, exmem, memwb)
                res[f"{int(exmem)}{int(memwb)}"] = dict(ex=ex, cycles=cycles)
        cases.append(dict(listing="\n".join(text(i) for i in prog), results=res))
    with open(out, "w") as fh:
        fh.write('{"cases": [\n' + ",\n".join(json.dumps(c, separators=(",", ":")) for c in cases) + "\n]}\n")
    print(len(cases), "programs")


if __name__ == "__main__":
    main(sys.argv[1])
