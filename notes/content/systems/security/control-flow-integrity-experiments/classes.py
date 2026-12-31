"""Which functions of Redis pass the check at each indirect call? Reads the objects of build.sh.

usage: classes.py <folder with .o files>   (writes classes.json beside this file)
"""
import collections, glob, json, os, re, subprocess, sys

M = (1 << 64) - 1
P1, P2, P3, P4, P5 = (0x9E3779B185EBCA87, 0xC2B2AE3D27D4EB4F, 0x165667B19E3779F9,
                      0x85EBCA77C2B2AE63, 0x27D4EB2F165667C5)


def type_hash(mangled):
    """Clang's kCFI hash: the low 32 bits of xxHash64 (inputs under 32 bytes only)."""
    b = ("_ZTS" + mangled).encode()
    assert len(b) < 32
    rot = lambda x, r: ((x << r) | (x >> (64 - r))) & M
    h = (P5 + len(b)) & M
    while len(b) >= 8:
        k = rot(int.from_bytes(b[:8], "little") * P2 & M, 31) * P1 & M
        h = (rot(h ^ k, 27) * P1 + P4) & M
        b = b[8:]
    if len(b) >= 4:
        h = (rot(h ^ (int.from_bytes(b[:4], "little") * P1 & M), 23) * P2 + P3) & M
        b = b[4:]
    for c in b:
        h = rot(h ^ (c * P5 & M), 11) * P1 & M
    h = (h ^ (h >> 33)) * P2 & M
    h = (h ^ (h >> 29)) * P3 & M
    return (h ^ (h >> 32)) & 0xFFFFFFFF


run = lambda *a: subprocess.run(a, capture_output=True, text=True, check=True).stdout
hashes, endbr, functions, taken, calls = {}, set(), set(), set(), []
unchecked = switches = 0
cnames = collections.defaultdict(collections.Counter)
for path in sorted(glob.glob(os.path.join(sys.argv[1], "*.o"))):
    obj = os.path.basename(path)
    glob_syms, start = set(), {}
    for line in run("readelf", "-sW", path).splitlines():
        f = line.split()
        if len(f) == 8 and f[3] == "FUNC" and f[6] != "UND" and not f[7].startswith("__cfi_"):
            key = f[7] if f[4] != "LOCAL" else f"{obj}:{f[7]}"
            functions.add(key)
            start[f[7]] = int(f[1], 16)
            if f[4] != "LOCAL":
                glob_syms.add(f[7])
    ctypes = dict(line.rstrip("\n").split("\t") for line in open(path[:-2] + ".types"))
    name = lambda n: n if n in glob_syms else f"{obj}:{n}"
    current, previous = None, []
    for line in run("objdump", "-d", "--no-show-raw-insn", path).splitlines():
        m = re.match(r"[0-9a-f]+ <(.+)>:$", line)
        if m:
            current, first, previous = m[1], True, []
            continue
        if ":\t" not in line:
            continue
        ins = re.sub(r"\s+", " ", line.split(":\t")[1]).strip()
        if current.startswith("__cfi_"):
            m = re.match(r"mov \$0x([0-9a-f]+),%eax", ins)
            if m:
                hashes[name(current[6:])] = int(m[1], 16)
                cnames[int(m[1], 16)][ctypes.get(current[6:])] += 1
        elif first:
            if ins == "endbr64":
                endbr.add(name(current))
            first = False
        switches += ins.startswith("notrack jmp")
        if re.match(r"(call|jmp) \*", ins):
            want = [re.match(r"mov \$0x([0-9a-f]+),%r1[01]d", p) for p in previous[-4:]]
            want = [w for w in want if w]
            if want:
                calls.append((name(current), -int(want[-1][1], 16) & 0xFFFFFFFF))
            else:
                unchecked += 1
        previous.append(ins)
    section = ""
    for line in run("readelf", "-rW", path).splitlines():
        m = re.match(r"Relocation section '\.rela(\S*)'", line)
        if m:
            section = m[1]
        m = re.match(r"[0-9a-f]+\s+[0-9a-f]+\s+(R_X86_64_\w+)\s+[0-9a-f]+\s+(\S+)(?: ([+-]) ([0-9a-f]+))?", line)
        if m and m[1] != "R_X86_64_PLT32" and not re.match(r"\.(kcfi_traps|eh_frame|debug|llvm)", section):
            # A local symbol appears as its section and an offset. Count it only at the function's first instruction,
            # since the tables of a switch point into the middle. In code the offset counts from the end of 4 bytes.
            offset = int((m[3] or "+") + (m[4] or "0"), 16) + 4 * section.startswith(".text")
            if not m[2].startswith(".text."):
                taken.add(m[2])
            elif offset == start.get(m[2][6:]):
                taken.add(name(m[2][6:]))
taken &= functions

size = collections.Counter(hashes.values())
pointed = collections.Counter(h for f, h in hashes.items() if f in taken)
sites = collections.Counter(h for _, h in calls)
# The hash is a function of the type alone, so it can be computed without the compiler.
for mangled, function in {"FvPvE": "zfree", "FvP6clientE": "getCommand", "FvvE": "resetServerStats"}.items():
    assert hashes[function] == type_hash(mangled), function
per_call = sorted(size[h] for _, h in calls)
out = {
    "functions": len(functions), "endbr64": len(endbr), "with hash": len(hashes),
    "types": len(size), "address taken": len(taken),
    "checked calls": len(calls), "types called": len(sites), "calls without a check": unchecked, "notrack jumps (switch tables)": switches,
    "median functions accepted per call": per_call[len(per_call) // 2],
    "calls that accept 10 or fewer": sum(n <= 10 for n in per_call),
    "calls that accept none": sum(n == 0 for n in per_call),
    "called types": [{"hash": f"{h:08x}", "type": cnames[h].most_common(1)[0][0] if h in size else None, "calls": n, "accepted": size[h],
                      "address taken": pointed[h],
                      "examples": [f for _, f in sorted((f not in taken, f.split(":")[-1])
                                                        for f, g in hashes.items() if g == h)[:5]]}
                     for h, n in sorted(sites.items(), key=lambda s: (-size[s[0]], -s[1], s[0]))],
}
here = os.path.dirname(os.path.abspath(__file__))
json.dump(out, open(os.path.join(here, "classes.json"), "w"), indent=1)
print(*(f"{k}: {v}" for k, v in out.items() if k != "called types"), sep="\n")
print("largest types of all: " + ", ".join(f"{cnames[h].most_common(1)[0][0]} {n}" for h, n in size.most_common(3)))
print("callers of void (client *):", *(f for f, h in calls if h == type_hash("FvP6clientE")))
