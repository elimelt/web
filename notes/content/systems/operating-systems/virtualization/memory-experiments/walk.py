#!/usr/bin/env python3
"""walk.py DUMP OUT VA...
Finds the running guest's control block (AMD's VMCB) in a dump of the host's physical memory, reads the two table roots
from it, and translates each guest-virtual address by hand, the way the hardware does after a TLB miss with nothing
cached: to read one entry of the guest's table, first walk the host's nested table to find where that entry is.
OUT gets each read as [table, level, address read, address it leads to]; the raw entries are printed."""
import json, mmap, struct, sys

dump, out, vas = sys.argv[1], sys.argv[2], [int(v, 16) for v in sys.argv[3:]]
f = open(dump, "rb")
mem = mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ)
read = lambda a: struct.unpack_from("<Q", mem, a)[0]
FRAME = 0x000FFFFFFFFFF000
index = lambda addr, level: (addr >> (12 + 9 * (level - 1))) & 511


def nested(root, gpa, reads):
    table = root & FRAME
    for level in (4, 3, 2, 1):
        at = table + 8 * index(gpa, level)
        entry = read(at)
        reads.append(["host", level, at, entry & FRAME, entry])
        if not entry & 1: raise LookupError("not present in the host's table")
        if level > 1 and entry & 0x80: raise LookupError("large page in the host's table")
        table = entry & FRAME
    return table | (gpa & 0xFFF)


def translate(host_root, guest_root, va):
    reads, table = [], guest_root & FRAME
    for level in (4, 3, 2, 1):
        at = nested(host_root, table + 8 * index(va, level), reads)
        entry = read(at)
        reads.append(["guest", level, at, entry & FRAME, entry])
        if not entry & 1: raise LookupError("not present in the guest's table")
        if level > 1 and entry & 0x80: raise LookupError("large page in the guest's table")
        table = entry & FRAME
    gpa = table | (va & 0xFFF)
    return reads, gpa, nested(host_root, gpa, reads)


for page in range(0, len(mem) - 4096, 4096):
    guest_root, host_root, nested_on, efer = (read(page + o) for o in (0x550, 0xB0, 0x90, 0x4D0))
    if not (nested_on & 1 and efer & 0x500 == 0x500 and 0 < host_root & FRAME < len(mem)): continue
    try: found = [translate(host_root, guest_root, va) for va in vas]
    except (LookupError, struct.error): continue
    walks = [dict(va=va, gpa=gpa, hpa=hpa, text=mem[hpa:hpa + 64].split(b"\0")[0].decode("latin1"), reads=[r[:4] for r in reads])
             for va, (reads, gpa, hpa) in zip(vas, found)]
    if not all(w["text"].startswith("found") for w in walks): continue
    json.dump(dict(guest_root=guest_root & FRAME, host_root=host_root & FRAME, walks=walks), open(out, "w"), separators=(",", ":"))
    seen = set()
    for w, (reads, _, _) in zip(walks, found):
        ats = [r[2] for r in w["reads"]]
        print(f"{w['va']:#x} -> {w['gpa']:#x} -> {w['hpa']:#x} {w['text']!r}: {len(ats)} reads, {len(set(ats))} addresses, "
              f"{len(set(ats) - seen)} not read before")
        seen |= set(ats)
        for r in reads: print(f"  {r[0]:5} L{r[1]} {r[2]:#011x} {r[4]:#018x}")
    break
else:
    sys.exit("no running guest found")
