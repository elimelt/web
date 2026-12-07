"""Independent reference for the page-walk figure (page-walk/model.ts).

Rebuilds the 4-level x86-64 page table from pt_snapshot.json and walks a set
of addresses, writing what each walk reads and returns. The bit positions
follow the Intel SDM, Vol. 3A, section 4.5 (4-level paging): P bit 0,
R/W 1, U/S 2, A 5, D 6, PS 7, physical address bits 51:12, XD bit 63. Table
pages are numbered from 0x1000000 in the order the walk of the leaves (sorted
by address) first needs them, as the figure does, so entry values compare
exactly. The figure adds one 1 GiB page at 0x7e8000000000 (frame 0x140000).

    python3 ref_walk.py pt_snapshot.json > page-walk.fixture.json
"""
import json
import random
import sys

BIT = {"P": 0, "RW": 1, "US": 2, "A": 5, "D": 6, "PS": 7, "XD": 63}
SIZES = {1: 4096, 2: 2 << 20, 3: 1 << 30}


def field(va, hi, lo):
    """Bits hi..lo of va, read from its 64-character binary string."""
    s = format(va, "064b")
    return int(s[63 - hi : 64 - lo], 2)


def index(va, level):
    hi = 47 - 9 * (4 - level)
    return field(va, hi, hi - 8)


def entry(addr, flags):
    v = addr
    for f in flags:
        v |= 1 << BIT[f]
    return v


snap = json.load(open(sys.argv[1]))
leaves = [dict(l) for l in snap["leaves"]]
leaves.append({"va": 0x7E8000000000, "n": 1, "pfn": 0x140000, "size": 1 << 30, "kind": "anon", "rw": 1, "nx": 1})
leaves.sort(key=lambda l: l["va"])
vmas = [v for v in snap["vmas"] if v["start"] < 1 << 47]
vmas.append({"start": 0x7E8000000000, "end": 0x7E8000000000 + (1 << 30), "perms": "rw-p", "name": "added"})

tables = {}
next_pfn = [0x1000000]


def new_table():
    p = next_pfn[0]
    next_pfn[0] += 1
    tables[p] = {}
    return p


cr3 = new_table()
for l in leaves:
    level = {4096: 1, 2 << 20: 2, 1 << 30: 3}[l["size"]]
    for k in range(l["n"]):
        va = l["va"] + k * l["size"]
        pfn = l["pfn"] if l["kind"] == "zero" else l["pfn"] + k * (l["size"] // 4096)
        flags = ["P", "US", "A"]
        if l["rw"]:
            flags.append("RW")
        if l["kind"] == "anon" and l["rw"]:
            flags.append("D")
        if level > 1:
            flags.append("PS")
        if l["nx"]:
            flags.append("XD")
        t = cr3
        for lv in range(4, level, -1):
            i = index(va, lv)
            if i not in tables[t]:
                tables[t][i] = entry(new_table() * 4096, ["P", "RW", "US", "A", "D"])
            t = (tables[t][i] >> 12) & ((1 << 40) - 1)
        tables[t][index(va, level)] = entry(pfn * 4096, flags)


def bit(v, name):
    return (v >> BIT[name]) & 1


def walk(va):
    top = field(va, 63, 47)
    if top not in (0, (1 << 17) - 1):
        return {"outcome": "gp"}
    if top:
        return {"outcome": "kernel"}
    t, reads = cr3, []
    user = write = execute = True
    for lv in (4, 3, 2, 1):
        e = tables[t].get(index(va, lv), 0)
        reads.append(e)
        if not bit(e, "P"):
            return {"outcome": "fault", "faultLevel": lv, "entries": [hex(x) for x in reads]}
        user &= bit(e, "US") == 1
        write &= bit(e, "RW") == 1
        execute &= bit(e, "XD") == 0
        if lv == 1 or (lv in (2, 3) and bit(e, "PS")):
            size = SIZES[lv]
            base = (e & ((1 << 52) - 1)) // size * size
            return {
                "outcome": "page",
                "size": size,
                "pa": hex(base + va % size),
                "user": user,
                "write": user and write,
                "exec": user and execute,
                "entries": [hex(x) for x in reads],
            }
        t = (e >> 12) & ((1 << 40) - 1)


rng = random.Random(20261207)
addrs = set()
for l in leaves:
    span = l["n"] * l["size"]
    addrs.update({l["va"] + rng.randrange(span)})
for v in vmas:
    addrs.update({v["start"], v["end"] - 1, v["start"] + rng.randrange(v["end"] - v["start"])})
for _ in range(150):
    addrs.add(rng.randrange(1 << 47))
for _ in range(40):
    addrs.add(rng.randrange(1 << 64))
addrs.update({0, (1 << 47) - 1, 1 << 47, 0xFFFF800000000000, 0xFFFF888000000000, (1 << 64) - 1, 0x0000800000001000})

out = [{"va": hex(a), **walk(a)} for a in sorted(addrs)]
json.dump({"tables": sum(1 for _ in tables), "cases": out}, sys.stdout, separators=(",", ":"))
