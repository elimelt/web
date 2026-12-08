"""Independent reference for the trap-frame figure's tests.

Reads the recorded registers (trapframe.json) and the timing runs
(trapcost.tsv) beside this script, and the x86-64 struct pt_regs and
MSR_SYSCALL_MASK from a Linux v6.18 checkout, then writes the facts the
figure must reproduce to the plugin's test fixture.

    python3 ref_frames.py LINUX_SRC > trap-frame.fixture.json

LINUX_SRC holds arch/x86/include/asm/ptrace.h and arch/x86/kernel/cpu/common.c
from tag v6.18 (https://github.com/torvalds/linux/tree/v6.18).
"""
import csv
import json
import re
import statistics
import sys
from pathlib import Path

here = Path(__file__).parent
src = Path(sys.argv[1])

# struct pt_regs for x86-64: the second definition in ptrace.h (the first is
# the i386 one). Field names in declaration order = increasing address.
text = (src / "arch/x86/include/asm/ptrace.h").read_text()
body = text.split("#else /* __i386__ */", 1)[1]
start = body.index("struct pt_regs {")
depth, end = 0, start
for i in range(start, len(body)):  # find the brace that closes the struct
    if body[i] == "{":
        depth += 1
    elif body[i] == "}":
        depth -= 1
        if depth == 0:
            end = i
            break
body = re.sub(r"/\*.*?\*/", "", body[start:end], flags=re.S)
fields = []
for line in body.splitlines():
    line = line.strip()
    m = re.match(r"unsigned long\s+(\w+);", line)
    if m:
        fields.append(m.group(1))
    m = re.match(r"u16\s+(cs|ss);", line)
    if m:
        fields.append(m.group(1))
# Push order (first pushed = highest address) is the reverse.
push_order = list(reversed(fields))

# MSR_SYSCALL_MASK as written by idt_syscall_init().
common = (src / "arch/x86/kernel/cpu/common.c").read_text()
mask_src = common[common.index("wrmsrq(MSR_SYSCALL_MASK") :]
mask_src = mask_src[: mask_src.index(");")]
EFLAGS = {"CF": 0, "PF": 2, "AF": 4, "ZF": 6, "SF": 7, "TF": 8, "IF": 9, "DF": 10,
          "OF": 11, "IOPL": None, "NT": 14, "RF": 16, "AC": 18, "ID": 21}
fmask = 0
for name in re.findall(r"X86_EFLAGS_(\w+)", mask_src):
    fmask |= (3 << 12) if name == "IOPL" else (1 << EFLAGS[name])

rec = json.loads((here / "trapframe.json").read_text())
h = lambda s: int(s, 16)
sc = rec["syscall"]
ex = sc["exit_stop"]
user_flags = h(sc["entry_stop"]["eflags"])
TASK_SIZE_MAX = (1 << 47) - 4096  # 4-level paging; the 5-level value is larger
sysret = {
    "rcx_eq_rip": h(ex["rcx"]) == h(ex["rip"]),
    "r11_eq_flags": h(ex["r11"]) == h(ex["eflags"]),
    "user_segments": h(ex["cs"]) == 0x33 and h(ex["ss"]) == 0x2B,
    "canonical_rip": h(ex["rip"]) < TASK_SIZE_MAX,
    "no_rf_tf": (h(ex["eflags"]) & ((1 << 16) | (1 << 8))) == 0,
}
fa = rec["fault"]
uc = fa["ucontext"]
err = h(uc["err"])
decoded = [name for bit, name in [(0, "P"), (1, "W"), (2, "U"), (3, "RSVD"), (4, "I/D"), (5, "PK")] if err >> bit & 1]

rows = list(csv.DictReader(open(here / "trapcost.tsv"), delimiter="\t"))
cost = {}
for r in rows:
    cost.setdefault(r["case"], []).append(float(r["ns_per_op"]))
cost = {k: {"runs": len(v), "median": statistics.median(v), "min": min(v), "max": max(v)} for k, v in cost.items()}

json.dump({
    "pt_regs_fields": fields,
    "push_order": push_order,
    "pt_regs_bytes": 8 * len(fields),
    "fmask": hex(fmask),
    "kernel_entry_rflags": hex(user_flags & ~fmask),
    "sysret": sysret,
    "fault_rf_set": bool(h(uc["eflags"]) >> 16 & 1),
    "fault_error_bits": decoded,
    "fault_cr2_is_page": h(uc["cr2"]) == h(fa["page"]),
    "fault_rip_is_store": h(uc["rip"]) == h(fa["fault_insn_label"]),
    "signal_frame_bytes": h(uc["rsp"]) - h(fa["ucontext_addr"]),
    "syscall_insn": hex(h(sc["after_syscall_label"]) - 2),
    "cost": cost,
}, sys.stdout, indent=1)
print()
