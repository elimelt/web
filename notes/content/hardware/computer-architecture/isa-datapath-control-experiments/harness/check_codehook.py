"""Cross-check for mix.py: counts the same timed region with a per-instruction
(UC_HOOK_CODE) hook and taken branches from consecutive PCs.
usage: python check_codehook.py <elf>"""
import sys
from collections import Counter
from elftools.elf.elffile import ELFFile
from unicorn import UC_ARCH_RISCV, UC_HOOK_CODE, UC_MODE_RISCV32, Uc
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mix

path = sys.argv[1]
with open(path, "rb") as f:
    elf = ELFFile(f)
    syms = {s.name: s["st_value"] for s in elf.get_section_by_name(".symtab").iter_symbols()}
    uc = Uc(UC_ARCH_RISCV, UC_MODE_RISCV32)
    uc.mem_map(mix.BASE, mix.SIZE)
    for seg in elf.iter_segments():
        if seg["p_type"] == "PT_LOAD":
            uc.mem_write(seg["p_vaddr"], seg.data())
st = {"on": False, "prev": None, "prevw": 0}
cnt = Counter()
taken = [0]
def hook(u, addr, size, _):
    if addr == syms["start_trigger"]: st["on"] = True
    elif addr == syms["stop_trigger"]: st["on"] = False
    if st["prev"] is not None and (st["prevw"] & 0x7F) == 0x63 and addr != st["prev"] + 4:
        taken[0] += 1
    st["prev"] = None
    if not st["on"]: return
    w = int.from_bytes(u.mem_read(addr, 4), "little")
    cnt[mix.classify(w)] += 1
    st["prev"], st["prevw"] = addr, w
uc.hook_add(UC_HOOK_CODE, hook)
entry = syms["_start"]
code = bytes(uc.mem_read(entry, 64))
end = next(entry + i for i in range(0, 64, 4) if int.from_bytes(code[i:i+4], "little") == 0x00100073)
uc.emu_start(entry, end)
print({"instructions": sum(cnt.values()), "mix": dict(cnt), "branches_taken": taken[0]})
