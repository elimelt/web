"""Reference data for the rv-datapath figure's tests.

usage: python make_fixture.py sum.elf > rv-datapath.fixture.json

1. program: sum.elf (sum.c compiled by clang -O2 -march=rv32i, linked by
   ld.lld) single-stepped in Unicorn; after every instruction the PC, all 32
   registers and the data and stack words are recorded.
2. cases: random RV32I instructions (every base opcode except FENCE, ECALL,
   EBREAK) executed once each in Unicorn from a known register state, with
   the registers that changed, the next PC and the bytes around any memory
   access recorded.
3. Disassembly of every word by llvm-mc (-M no-aliases), the text the
   figure's own disassembler must reproduce.
"""
import json
import random
import subprocess
import sys

from elftools.elf.elffile import ELFFile
from unicorn import UC_ARCH_RISCV, UC_ERR_FETCH_UNMAPPED, UC_MODE_RISCV32, Uc, UcError
from unicorn import riscv_const as rc

REGS = [getattr(rc, f"UC_RISCV_REG_X{i}") for i in range(32)]
PC = rc.UC_RISCV_REG_PC
M32 = 0xFFFFFFFF


def llvm_mc(words):
    text = " ".join(f"0x{b:02x}" for w in words for b in w.to_bytes(4, "little"))
    out = subprocess.run(["llvm-mc", "--disassemble", "-triple=riscv32", "-M", "no-aliases"], input=text, capture_output=True, text=True, check=True).stdout
    lines = [" ".join(l.split()) for l in out.splitlines() if l.strip() and not l.strip().startswith(".text")]
    assert len(lines) == len(words), (len(lines), len(words))
    return [l.replace(" ", " ", 1) for l in lines]


def program(path):
    with open(path, "rb") as f:
        elf = ELFFile(f)
        uc = Uc(UC_ARCH_RISCV, UC_MODE_RISCV32)
        uc.mem_map(0, 0x10000)
        text = data = None
        for name in (".text", ".data"):
            s = elf.get_section_by_name(name)
            uc.mem_write(s["sh_addr"], s.data())
            if name == ".text":
                text = (s["sh_addr"], s.data())
            else:
                data = (s["sh_addr"], s.data())
        entry = elf["e_entry"]
    words = [int.from_bytes(text[1][i:i + 4], "little") for i in range(0, len(text[1]), 4)]
    ebreak = text[0] + 4 * words.index(0x00100073)
    steps = []
    pc = entry
    while pc != ebreak:
        uc.emu_start(pc, ebreak, count=1)
        pc = uc.reg_read(PC)
        mem = lambda a, n: [int.from_bytes(uc.mem_read(a + 4 * i, 4), "little") for i in range(n)]
        steps.append({"pc": pc, "regs": [uc.reg_read(r) for r in REGS], "data": mem(data[0], len(data[1]) // 4), "stack": mem(0x2FF0, 4)})
    return {
        "text": {"base": text[0], "words": words, "asm": llvm_mc(words)},
        "data": {"base": data[0], "words": [int.from_bytes(data[1][i:i + 4], "little") for i in range(0, len(data[1]), 4)]},
        "entry": entry,
        "steps": steps,
    }


# Encoders for the random cases (fields per the unprivileged spec, ch. 2).
def r(f7, rs2, rs1, f3, rd, op): return (f7 << 25) | (rs2 << 20) | (rs1 << 15) | (f3 << 12) | (rd << 7) | op
def i(imm, rs1, f3, rd, op): return ((imm & 0xFFF) << 20) | (rs1 << 15) | (f3 << 12) | (rd << 7) | op
def s(imm, rs2, rs1, f3, op): return (((imm >> 5) & 0x7F) << 25) | (rs2 << 20) | (rs1 << 15) | (f3 << 12) | ((imm & 0x1F) << 7) | op
def b(imm, rs2, rs1, f3, op):
    return (((imm >> 12) & 1) << 31) | (((imm >> 5) & 0x3F) << 25) | (rs2 << 20) | (rs1 << 15) | (f3 << 12) | (((imm >> 1) & 0xF) << 8) | (((imm >> 11) & 1) << 7) | op
def u(imm20, rd, op): return ((imm20 & 0xFFFFF) << 12) | (rd << 7) | op
def j(imm, rd, op):
    return (((imm >> 20) & 1) << 31) | (((imm >> 1) & 0x3FF) << 21) | (((imm >> 11) & 1) << 20) | (((imm >> 12) & 0xFF) << 12) | (rd << 7) | op

ALU_R = {"add": (0, 0), "sub": (0x20, 0), "sll": (0, 1), "slt": (0, 2), "sltu": (0, 3), "xor": (0, 4), "srl": (0, 5), "sra": (0x20, 5), "or": (0, 6), "and": (0, 7)}
ALU_I = {"addi": 0, "slti": 2, "sltiu": 3, "xori": 4, "ori": 6, "andi": 7}
SHIFT_I = {"slli": (0, 1), "srli": (0, 5), "srai": (0x20, 5)}
BR = {"beq": 0, "bne": 1, "blt": 4, "bge": 5, "bltu": 6, "bgeu": 7}
LD = {"lb": (0, 1), "lh": (1, 2), "lw": (2, 4), "lbu": (4, 1), "lhu": (5, 2)}
ST = {"sb": (0, 1), "sh": (1, 2), "sw": (2, 4)}
OPS = list(ALU_R) + list(ALU_I) + list(SHIFT_I) + list(BR) + list(LD) + list(ST) + ["lui", "auipc", "jal", "jalr"]
EDGE = [0, 1, M32, 0x7FFFFFFF, 0x80000000, 0x80000001, 31, 32, 0xFFFFFF80, 0x7FF, 0xFFFFF800]
CODE, DATA, DATA_SIZE = 0x10000, 0x20000, 0x2000


def init_reg(k, idx):
    """Register idx's value before case k, reproduced by the JS test."""
    return 0 if idx == 0 else (idx * 0x9E3779B1 + k * 0x85EBCA6B) & M32


def cases(n_per_op, seed):
    rng = random.Random(seed)
    out = []
    for rep in range(n_per_op):
        for op in OPS:
            k = len(out)
            rd, rs1, rs2 = rng.randrange(32), rng.randrange(32), rng.randrange(32)
            val = lambda: rng.choice(EDGE) if rng.random() < 0.3 else rng.getrandbits(32)
            pc = CODE + 4 * rng.randrange(0x3F0)
            sets = {}
            imm12 = rng.choice([0, 1, -1, 2047, -2048, 4, -4]) if rng.random() < 0.3 else rng.randrange(-2048, 2048)
            access = None
            if op in ALU_R:
                f7, f3 = ALU_R[op]; w = r(f7, rs2, rs1, f3, rd, 0x33)
                sets = {rs1: val(), rs2: val()}
            elif op in ALU_I:
                w = i(imm12, rs1, ALU_I[op], rd, 0x13); sets = {rs1: val()}
            elif op in SHIFT_I:
                f7, f3 = SHIFT_I[op]; sh = rng.randrange(32); w = i((f7 << 5) | sh, rs1, f3, rd, 0x13); sets = {rs1: val()}
            elif op in BR:
                off = 4 * rng.randrange(-1024, 1024)
                w = b(off, rs2, rs1, BR[op], 0x63)
                v = val(); sets = {rs1: v, rs2: v if rng.random() < 0.25 else val()}
            elif op in LD or op in ST:
                rs1 = rs1 or rng.randrange(1, 32)
                f3, size = (LD | ST)[op]
                addr = DATA + 8 + size * rng.randrange((DATA_SIZE - 16) // size)
                if op in ST and rs2 == rs1:
                    rs2 = 0 if rs1 != 0 else 1
                sets = {rs1: (addr - imm12) & M32}
                if op in ST:
                    sets[rs2] = val()
                    w = s(imm12, rs2, rs1, f3, 0x23)
                else:
                    w = i(imm12, rs1, f3, rd, 0x03)
                access = addr & ~3
            elif op in ("lui", "auipc"):
                w = u(rng.getrandbits(20), rd, 0x37 if op == "lui" else 0x17)
            elif op == "jal":
                w = j(4 * rng.randrange(-(1 << 18), 1 << 18), rd, 0x6F)
            else:  # jalr: keep (rs1 + imm) & ~1 four-byte aligned
                target = (rng.getrandbits(30) << 2) | rng.choice([0, 1])
                if rs1 == 0:
                    imm12 = rng.choice([0, 1, 4, 5, -4, -3, 2044, 2045, -2048])
                else:
                    sets = {rs1: (target - imm12) & M32}
                w = i(imm12, rs1, 0, rd, 0x67)
            sets.pop(0, None)
            regs = [init_reg(k, x) for x in range(32)]
            for x, v in sets.items():
                regs[x] = v
            uc = Uc(UC_ARCH_RISCV, UC_MODE_RISCV32)
            uc.mem_map(CODE, 0x1000)
            uc.mem_map(DATA, DATA_SIZE)
            mem = bytes(rng.getrandbits(8) for _ in range(DATA_SIZE)) if access is not None else bytes(DATA_SIZE)
            uc.mem_write(DATA, mem)
            uc.mem_write(pc, w.to_bytes(4, "little"))
            for x in range(1, 32):
                uc.reg_write(REGS[x], regs[x])
            try:
                uc.emu_start(pc, pc + 4, count=1)
            except UcError as e:
                # A taken branch or jump outside the mapped page: the
                # instruction retired and the fetch of its target failed.
                assert e.errno == UC_ERR_FETCH_UNMAPPED and op in ("jal", "jalr") + tuple(BR), (op, e)
            after = [uc.reg_read(rr) for rr in REGS]
            case = {"op": op, "word": w, "pc": pc, "set": {str(x): v for x, v in sets.items()}, "next": uc.reg_read(PC),
                    "changed": {str(x): after[x] for x in range(32) if after[x] != regs[x]}}
            if access is not None:
                case["mem"] = {"addr": access, "before": list(mem[access - DATA:access - DATA + 4]), "after": list(uc.mem_read(access, 4))}
            out.append(case)
    asm = llvm_mc([c["word"] for c in out])
    for c, a in zip(out, asm):
        c["asm"] = a
    return out


if __name__ == "__main__":
    fx = {"program": program(sys.argv[1]), "cases": cases(14, 20261207)}
    json.dump(fx, sys.stdout, separators=(",", ":"))
