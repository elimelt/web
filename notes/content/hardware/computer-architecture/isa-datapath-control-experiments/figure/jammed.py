"""sum(a, 4) on a single-cycle RV32I machine with one control line jammed.

usage: python3 jammed.py unicorn.json > jammed.json

Written apart from the figure's TypeScript model, as its reference: both must
agree on how every jammed run ends. Program and data come from unicorn.json.
"""
import json
import sys

fx = json.load(open(sys.argv[1]))["program"]
WORDS, TEXT, DATA = fx["text"]["words"], fx["text"]["base"], fx["data"]["base"]
END = TEXT + 4 * len(WORDS)
M = 0xFFFFFFFF
LIMIT = 2000
s32 = lambda x: ((x & M) ^ 0x80000000) - 0x80000000
bits = lambda w, hi, lo: (w >> lo) & ((1 << (hi - lo + 1)) - 1)


def imm(w, fmt):
    neg = -(w >> 31)
    return {
        "I": w >> 20 | neg << 12,
        "S": bits(w, 31, 25) << 5 | bits(w, 11, 7) | neg << 12,
        "B": bits(w, 7, 7) << 11 | bits(w, 30, 25) << 5 | bits(w, 11, 8) << 1 | neg << 12,
        "U": w & 0xFFFFF000,
        "J": bits(w, 19, 12) << 12 | bits(w, 20, 20) << 11 | bits(w, 30, 21) << 1 | neg << 20,
    }[fmt] & M


def decoder(w):
    """The nine lines. Open ones get the first choice: I, signed, rs1, ALU."""
    op, f3 = w & 127, bits(w, 14, 12)
    c = dict(PCSel="PC+4", ImmSel="I", RegWEn=1, BrUn=0, ASel="rs1", BSel="imm", ALUSel="add", MemRW="read", WBSel="ALU")
    fn = {0: "add", 1: "sll"}.get(f3, "?")  # all that this program needs
    if op == 0x33: c.update(BSel="rs2", ALUSel=fn)
    elif op == 0x13: c.update(ALUSel=fn)
    elif op == 0x03: c.update(WBSel="Mem")
    elif op == 0x23: c.update(ImmSel="S", RegWEn=0, MemRW="write")
    elif op == 0x63: c.update(ImmSel="B", RegWEn=0, ASel="PC", BrUn=int(f3 >= 6), PCSel="branch")
    elif op == 0x67: c.update(PCSel="ALU", WBSel="PC+4")
    elif op == 0x6F: c.update(ImmSel="J", ASel="PC", PCSel="ALU", WBSel="PC+4")
    elif op == 0x37: c.update(ImmSel="U", ALUSel="B")
    elif op == 0x17: c.update(ImmSel="U", ASel="PC")
    else: return None
    return c


def run(jam):
    r = [0] * 32
    r[1], r[10], r[11] = 0x1008, DATA, 4  # return address, a, n
    mem = {TEXT + 4 * i: w for i, w in enumerate(WORDS)}
    mem |= {DATA + 4 * i: w for i, w in enumerate(fx["data"]["words"])}
    pc, path = 0x100C, []

    def done(end, at=None):
        return dict(jam=jam, end=end, at=at, n=len(path), path=path[:40], regs=[s32(x) for x in r],
                    array=[s32(mem[DATA + 4 * i]) for i in range(4)])

    while len(path) < LIMIT:
        if pc % 4 or not TEXT <= pc < END: return done("lost", pc)
        w = mem[pc]
        if w == 0x00100073: return done("returns")
        c = decoder(w)
        if c is None: return done("unknown", pc)
        c |= {k: v for k, v in jam.items() if k != "PCSel"}
        a, b, f3 = r[bits(w, 19, 15)], r[bits(w, 24, 20)], bits(w, 14, 12)
        less = a < b if c["BrUn"] else s32(a) < s32(b)
        if c["PCSel"] == "branch":
            c["PCSel"] = "ALU" if [a == b, a != b, 0, 0, less, not less, less, not less][f3] else "PC+4"
        c |= jam
        x = pc if c["ASel"] == "PC" else a
        z = imm(w, c["ImmSel"]) if c["BSel"] == "imm" else b
        y = {"add": x + z, "sub": x - z, "sll": x << (z & 31), "B": z}[c["ALUSel"]] & M
        if (c["WBSel"] == "Mem" or c["MemRW"] == "write") and y % 4: return done("misaligned", y)
        back = {"ALU": y, "Mem": mem.get(y, 0), "PC+4": pc + 4}[c["WBSel"]]
        if c["MemRW"] == "write": mem[y] = b
        if c["RegWEn"] and bits(w, 11, 7): r[bits(w, 11, 7)] = back & M
        path.append(pc)
        pc = y & ~1 if c["PCSel"] == "ALU" else pc + 4
    return done("endless")


CHOICES = dict(PCSel=["PC+4", "ALU"], ImmSel=list("ISBUJ"), RegWEn=[0, 1], BrUn=[0, 1], ASel=["rs1", "PC"],
               BSel=["rs2", "imm"], ALUSel=["add", "sll", "sub"], MemRW=["read", "write"], WBSel=["ALU", "Mem", "PC+4"])
runs = [run({})] + [run({k: v}) for k, vs in CHOICES.items() for v in vs]
print("[\n" + ",\n".join(json.dumps(x) for x in runs) + "\n]")
