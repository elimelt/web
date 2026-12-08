"""Parse the loop bodies of the sm_90 SASS in kernels.sass into programs.json.

Each grid-stride loop body (from the back-edge branch's target to the branch)
becomes a list of instructions with an issue class, the registers it reads and
writes, and the bytes a warp moves for loads and stores. Usage:

    python3 extract.py kernels.sass > programs.json
"""
import json
import re
import sys

LINE = re.compile(r"/\*([0-9a-f]{4})\*/\s+(@!?P\d\s+)?([A-Z0-9_.]+)\s*([^;]*);")
FUNC = re.compile(r"Function : (\S+)")

KERNELS = {"_Z3addPKfS0_Pfi": "add", "_Z6add_v4PK6float4S1_PS_i": "add_v4",
           "_Z4polyPKfPfffi": "poly"}


def regs(token, width=1):
    """Registers named by one operand: R4, R4.64 (R4,R5), P0, [R2.64], !P0."""
    out = []
    for name, bits in re.findall(r"\b(R\d+|P\d+|UR\d+)(?:\.(64))?\b", token):
        n = int(re.sub(r"\D", "", name))
        prefix = re.sub(r"\d", "", name)
        count = 2 if bits == "64" else width
        out += [f"{prefix}{n + k}" for k in range(count)]
    return out


def vector_width(op):
    m = re.search(r"\.(64|128)\b", op)
    return {"64": 2, "128": 4}.get(m.group(1) if m else "", 1)


def parse(op, guard, args):
    ops = [a.strip() for a in args.split(",")] if args else []
    base = op.split(".")[0]
    src = regs(guard) if guard else []
    if base == "LDG":
        w = vector_width(op)
        return {"cls": "load", "dst": regs(ops[0], w), "src": src + regs(ops[1]),
                "bytes": 32 * 4 * w}
    if base == "STG":
        w = vector_width(op)
        return {"cls": "store", "dst": [], "src": src + regs(ops[0]) + regs(ops[1], w),
                "bytes": 32 * 4 * w}
    if base == "BRA":
        return {"cls": "branch", "dst": [], "src": src}
    if base == "ISETP":  # ISETP.cmp P0, PT, a, b, PT: first operand is the result
        return {"cls": "alu", "dst": regs(ops[0]), "src": src + sum((regs(o) for o in ops[2:]), [])}
    # IMAD, IMAD.WIDE (64-bit result), IADD3, FADD, FFMA: first operand is the result
    width = 2 if op.startswith("IMAD.WIDE") else 1
    return {"cls": "alu", "dst": regs(ops[0], width), "src": src + sum((regs(o) for o in ops[1:]), [])}


def main(path):
    funcs, cur = {}, None
    for line in open(path):
        f = FUNC.search(line)
        if f:
            cur = KERNELS.get(f.group(1))
            if cur:
                funcs[cur] = []
            continue
        m = LINE.search(line)
        if m and cur:
            funcs[cur].append((int(m.group(1), 16), (m.group(2) or "").strip(), m.group(3), m.group(4).strip()))
    out = {}
    for name, insts in funcs.items():
        # The loop is the backward conditional branch; its target opens the body.
        branch = next(i for i in insts if i[2] == "BRA" and i[1])
        target = int(branch[3], 16)
        body = [i for i in insts if target <= i[0] <= branch[0]]
        prog = []
        for addr, guard, op, args in body:
            ins = parse(op, guard, args)
            ins = {"pc": f"{addr:04x}", "sass": (guard + " " if guard else "") + op + (" " + args if args else ""), **ins}
            ins["dst"] = [r for r in ins["dst"] if r not in ("RZ", "PT")]
            ins["src"] = [r for r in ins["src"] if not r.startswith("UR")]  # uniform registers are loop-invariant here
            prog.append(ins)
        out[name] = prog
    json.dump(out, sys.stdout, indent=1)
    print()


if __name__ == "__main__":
    main(sys.argv[1])
