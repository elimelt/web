"""Writes programs.bin: raw eBPF programs for vload.c to offer to a kernel.

A record is a name, what vload needs to know (log level, size of the one map),
and the instructions. Instructions are written by hand, so that no compiler
stands between the program on the page and the one the verifier sees.
"""
import struct
import subprocess
import sys

# opcodes: <class><operation>, K = constant operand, X = register operand
MOV, MOVR = 0xB7, 0xBF
ADD, ADDR, SUBR, XORR = 0x07, 0x0F, 0x1F, 0xAF
AND, MOD, DIV, SHR, SHL = 0x57, 0x97, 0x37, 0x77, 0x67
LDB, LDW, LDD = 0x71, 0x61, 0x79          # load 1, 4, 8 bytes
STB, STD, STXD, XADD = 0x72, 0x7A, 0x7B, 0xDB
JGT, JGTR, JSGT, JLE, JLT, JNE = 0x25, 0x2D, 0x65, 0xB5, 0xA5, 0x55
CALL, EXIT, LDMAP = 0x85, 0x95, 0x18


def i(op, dst=0, src=0, off=0, imm=0):
    return struct.pack("<BBhi", op, src << 4 | dst, off, imm)


OUT = i(EXIT)
MAP = i(LDMAP, 6, 2) + i(0)               # r6 = &map value; vload fills in the map
records = []


def add(name, body, level=2, map_size=0):
    head = struct.pack("<48sIIIIII", name.encode(), 6, level, map_size, 0, 0, len(body) // 8)
    records.append(head + body)


# --- the table lookup: 16 bytes of stack, indexed by a value from the packet

LIMITS = {
    "none": b"",
    "and15": i(AND, 1, imm=15),
    "and31": i(AND, 1, imm=31),
    "mod16": i(MOD, 1, imm=16),
    "mod10": i(MOD, 1, imm=10),
    "div16": i(DIV, 1, imm=16),
    "shr4": i(SHR, 1, imm=4),
    "gt15": (JGT, 15),
    "gt16": (JGT, 16),
    "sgt15": (JSGT, 15),
    "cap15": i(JLE, 1, 0, 1, 15) + i(MOV, 1, imm=15),
    "sub_self": i(MOVR, 6, 1) + i(SUBR, 1, 6),
    "xor_self": i(MOVR, 6, 1) + i(XORR, 1, 6),
    # a test on something else than r1 itself
    "test_copy": i(MOVR, 6, 1) + i(JGT, 6, 0, 4, 15),
    "test_plus1": i(MOVR, 6, 1) + i(ADD, 6, imm=1) + i(JGT, 6, 0, 4, 16),
    "test_double": i(MOVR, 6, 1) + i(SHL, 6, imm=1) + i(JGT, 6, 0, 4, 30),
}


def table(size, limit, check=True):
    load = {1: LDB, 8: LDD}[size]
    use = i(MOVR, 5, 10) + i(ADD, 5, imm=-16) + i(ADDR, 5, 1) + i(LDB, 0, 5)
    lim = LIMITS[limit]
    if isinstance(lim, tuple):            # leave the program when the test is true
        lim = i(lim[0], 1, 0, len(use) // 8, lim[1])
    body = i(load, 1, 2) + lim + use
    head = i(LDW, 2, 1, 0) + i(LDW, 3, 1, 4) + i(MOV, 0, imm=1)
    head += i(STD, 10, 0, -16) + i(STD, 10, 0, -8)
    if check:
        head += i(MOVR, 4, 2) + i(ADD, 4, imm=size) + i(JGTR, 4, 3, len(body) // 8)
    return head + body + OUT


for size in (1, 8):
    for limit in LIMITS:
        if size == 8 and limit in ("test_copy", "test_plus1"):
            continue                      # only asked for one byte
        add(f"table:{size}:{limit}", table(size, limit))
add("table:1:and15:unchecked", table(1, "and15", check=False))


# --- k packet bytes, each may add a different power of two to r5

def paths(k, last):
    """last: what happens to r5. "store" it, use it as an "index" of the map value,
    or "forget" it first: store it, read it back, mask it, then use it as an index."""
    body = i(MOV, 5)
    for b in range(k):
        body += i(LDB, 1, 2, b) + i(JLE, 1, 0, 1, 127) + i(ADD, 5, imm=1 << b)
    if last == "index":
        body += MAP + i(ADDR, 6, 5) + i(LDB, 0, 6)
    elif last == "store":
        body += MAP + i(STXD, 6, 5) + i(MOV, 0)
    else:
        body += MAP + i(STXD, 6, 5) + i(LDD, 5, 6) + i(AND, 5, imm=(1 << k) - 1)
        body += i(ADDR, 6, 5) + i(LDB, 0, 6)
    head = i(LDW, 2, 1, 0) + i(LDW, 3, 1, 4) + i(MOV, 0, imm=1)
    head += i(MOVR, 4, 2) + i(ADD, 4, imm=k) + i(JGTR, 4, 3, len(body) // 8)
    return head + body + OUT


for k in (1, 2, 3, 4, 5, 8, 12, 16, 17, 18):
    for last in ("store", "index", "forget"):
        add(f"paths:{k}:{last}", paths(k, last), level=2 if k < 8 else 4, map_size=max(8, 1 << k))


# --- loops of n turns; r1 counts, r0 or the map holds the result

def loop(n, before, body, after=b""):
    turn = body + i(ADD, 1, imm=1)
    back = i(JLT, 1, 0, -(len(turn) // 8) - 1, n)
    return before + i(MOV, 1) + turn + back + after + OUT


BYTE = i(MOVR, 2, 1) + i(AND, 2, imm=4095) + i(ADDR, 2, 6) + i(LDB, 3, 2)   # r3 = map[i & 4095]
SEED = i(LDD, 0, 6)                       # r0 = a number out of the map
LOOPS = {
    "count": (i(MOV, 0), i(ADD, 0, imm=7), b""),
    "sum": (i(MOV, 0), i(ADDR, 0, 1), b""),
    "sum_in_map": (MAP, i(XADD, 6, 1), i(MOV, 0)),
    "sum_seeded": (MAP + SEED, i(ADDR, 0, 1), b""),
    "bytes": (MAP + i(MOV, 0), BYTE + i(ADDR, 0, 3), b""),
    "bytes_seeded": (MAP + SEED, BYTE + i(ADDR, 0, 3), b""),
    "bytes_in_map": (MAP, BYTE + i(XADD, 6, 3), i(MOV, 0)),
    "fill": (MAP, i(MOVR, 2, 1) + i(AND, 2, imm=4095) + i(ADDR, 2, 6) + i(STB, 2), i(MOV, 0)),
}
for name, (before, body, after) in LOOPS.items():
    for n in (10, 1000, 10_000_000):
        size = 4096 if name.startswith(("bytes", "fill")) else 8
        add(f"loop:{name}:{n}", loop(n, before, body, after), level=2 if n == 10 else 4, map_size=size)


# --- the same shapes from C: the xdp section of each object named on the command line

def readelf(*args):
    return subprocess.run(["llvm-readelf", *args], capture_output=True, text=True, check=True).stdout


def from_clang(path, section):
    """One section's instructions, with every global turned into an offset in the one map value."""
    text = path + ".text"
    subprocess.run(["llvm-objcopy", "-O", "binary", "--only-section=" + section, path, text], check=True)
    with open(text, "rb") as f:
        code = bytearray(f.read())
    where = {f[7]: int(f[1], 16) for f in map(str.split, readelf("-sW", path).splitlines()) if len(f) == 8 and f[0][0].isdigit()}
    of = ""
    for line in readelf("-rW", path).splitlines():
        f = line.split()
        if line.startswith("Relocation section"):
            of = f[2].strip("'").removeprefix(".rel")
        elif of == section and len(f) >= 5 and f[2] == "R_BPF_64_64":
            at = int(f[0], 16)
            code[at + 1] |= 2 << 4        # src_reg 2: the address of a map value
            struct.pack_into("<i", code, at + 12, where[f[4]])
    return bytes(code)


for path in sys.argv[1:]:
    name = path.rsplit("/", 1)[-1].removesuffix(".o")
    if name.startswith("way"):
        add(f"clang:{name}", from_clang(path, "xdp"))
    else:
        for section in ("xdp/a", "xdp/b"):
            add(f"clang:{name}:{section[-1]}", from_clang(path, section), level=4, map_size=8192)

with open("programs.bin", "wb") as f:
    f.write(b"".join(records))
print(len(records), "programs")
