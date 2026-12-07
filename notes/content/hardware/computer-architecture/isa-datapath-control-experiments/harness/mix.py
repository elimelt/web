"""Dynamic instruction mix of an RV32 ELF, run under the Unicorn emulator.

usage: python mix.py <elf> [...]   -> one JSON object per ELF on stdout

Unicorn (QEMU's TCG core) executes the program; a basic-block hook counts
how often each translated block runs, and every block is decoded once by
the field decoder below, so each dynamic instruction is attributed to a
class. Only the timed region (start_trigger .. stop_trigger) is counted.
Capstone disassembles every executed static instruction as a cross-check
of the decoder's classes. main's return value (0 = benchmark verified) is
reported, which checks that the emulated run computed the right answer.
"""
import json
import sys
from collections import Counter

from capstone import CS_ARCH_RISCV, CS_MODE_RISCV32, Cs
from elftools.elf.elffile import ELFFile
from unicorn import UC_ARCH_RISCV, UC_HOOK_BLOCK, UC_MODE_RISCV32, Uc
from unicorn.riscv_const import UC_RISCV_REG_A0, UC_RISCV_REG_PC

BASE, SIZE = 0x10000, 0x3F0000


def classify(w):
    op = w & 0x7F
    f3 = (w >> 12) & 7
    f7 = w >> 25
    if op == 0x03:
        return "load"
    if op == 0x23:
        return "store"
    if op == 0x63:
        return "branch"
    if op == 0x6F:
        return "jal"
    if op == 0x67:
        return "jalr"
    if op == 0x33:
        return "muldiv" if f7 == 1 else "alu_reg"
    if op == 0x13:
        return "alu_imm"
    if op in (0x37, 0x17):
        return "upper"
    return "system"


# Capstone mnemonics (with aliases) for each class, for the cross-check.
CS_CLASS = {
    "load": {"lb", "lh", "lw", "lbu", "lhu"},
    "store": {"sb", "sh", "sw"},
    "branch": {"beq", "bne", "blt", "bge", "bltu", "bgeu", "beqz", "bnez", "blez", "bgez", "bltz", "bgtz", "bgt", "ble", "bgtu", "bleu"},
    "jal": {"jal", "j"},
    "jalr": {"jalr", "jr", "ret"},
    "muldiv": {"mul", "mulh", "mulhsu", "mulhu", "div", "divu", "rem", "remu"},
    "alu_reg": {"add", "sub", "sll", "slt", "sltu", "xor", "srl", "sra", "or", "and", "neg", "snez", "sltz", "sgtz"},
    "alu_imm": {"addi", "slti", "sltiu", "xori", "ori", "andi", "slli", "srli", "srai", "mv", "li", "nop", "not", "seqz", "sext.b"},
    "upper": {"lui", "auipc"},
    "system": {"ecall", "ebreak", "fence", "unimp"},
}


def run(path):
    with open(path, "rb") as f:
        elf = ELFFile(f)
        syms = {s.name: s["st_value"] for s in elf.get_section_by_name(".symtab").iter_symbols()}
        uc = Uc(UC_ARCH_RISCV, UC_MODE_RISCV32)
        uc.mem_map(BASE, SIZE)
        for seg in elf.iter_segments():
            if seg["p_type"] == "PT_LOAD":
                uc.mem_write(seg["p_vaddr"], seg.data())
    start, stop = syms["start_trigger"], syms["stop_trigger"]
    # The ebreak after "call main" in crt0 ends the run.
    entry = syms["_start"]
    code = bytes(uc.mem_read(entry, 64))
    end = next(entry + i for i in range(0, 64, 4) if int.from_bytes(code[i:i + 4], "little") == 0x00100073)

    decoded = {}  # block address -> (list of words, size)
    counts = Counter()  # block address -> executions while counting
    taken = Counter()  # branch pc -> taken executions while counting
    state = {"on": False, "last": None}

    def hook(uc_, addr, size, _):
        if addr == start:
            state["on"] = True
        elif addr == stop:
            state["on"] = False
        last = state["last"]
        if last is not None and addr != last + 4:
            taken[last] += 1
        state["last"] = None
        if not state["on"]:
            return
        blk = decoded.get((addr, size))
        if blk is None:
            raw = bytes(uc_.mem_read(addr, size))
            words = [int.from_bytes(raw[i:i + 4], "little") for i in range(0, size, 4)]
            decoded[(addr, size)] = blk = words
        counts[(addr, size)] += 1
        if blk and (blk[-1] & 0x7F) == 0x63:
            state["last"] = addr + size - 4

    uc.hook_add(UC_HOOK_BLOCK, hook)
    uc.emu_start(entry, end)
    ret = uc.reg_read(UC_RISCV_REG_A0)

    mix = Counter()
    branch_exec = 0
    md = Cs(CS_ARCH_RISCV, CS_MODE_RISCV32)
    mismatches = []
    seen = set()
    for (addr, size), n in counts.items():
        for i, w in enumerate(decoded[(addr, size)]):
            c = classify(w)
            mix[c] += n
            pc = addr + 4 * i
            if c == "branch":
                branch_exec += n
            if pc not in seen:
                seen.add(pc)
                ins = next(md.disasm(w.to_bytes(4, "little"), pc), None)
                if ins is None or ins.mnemonic not in CS_CLASS[c]:
                    mismatches.append([hex(pc), hex(w), c, ins.mnemonic if ins else None])
    total = sum(mix.values())
    return {
        "elf": path.split("/")[-1].removesuffix(".elf"),
        "verified": ret == 0,
        "instructions": total,
        "static_instructions": len(seen),
        "mix": dict(mix),
        "branches_taken": sum(taken.values()),
        "branches": branch_exec,
        "capstone_mismatches": mismatches,
    }


if __name__ == "__main__":
    for p in sys.argv[1:]:
        print(json.dumps(run(p)), flush=True)
