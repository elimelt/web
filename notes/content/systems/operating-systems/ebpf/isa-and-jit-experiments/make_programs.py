"""make_programs.py OUT [PREFIX]: writes the raw BPF programs that rawjit.c loads,
all of them or those whose name starts with PREFIX."""
import json, random, re, struct, sys
from pathlib import Path

HERE = Path(__file__).parent
SOCKET_FILTER, XDP = 1, 6
out = []

def insn(op, dst=0, src=0, off=0, imm=0):
    return struct.pack("<BBhi", op, src << 4 | dst, off, imm)

def add(name, code, kind=SOCKET_FILTER, entries=0, value=8):
    if name.startswith(sys.argv[2] if len(sys.argv) > 2 else ""):
        out.append(struct.pack("<40sIIII", name.encode(), kind, entries, value, len(code) // 8) + code)

EXIT = insn(0xb7, 0) + insn(0x95)

# 1. One operation on every pair of r0 to r9, and the same program without it.
OPS = {"+=": 0x0f, "w+=": 0x0c, "*=": 0x2f, "<<=": 0x6f, "/=": 0x3f, "%=": 0x9f, "load": 0x79}
threes = b"".join(insn(0xb7, r, imm=3) for r in range(10))
stack = insn(0x7a, 10, off=-8) + b"".join(insn(0xbf, r, 10) + insn(0x07, r, imm=-8) for r in range(10))
add("grid base", threes + EXIT)
add("grid baseload", stack + EXIT)
for op, code in OPS.items():
    for d in range(10):
        for s in range(10):
            add(f"grid {op} {d} {s}", (stack if op == "load" else threes) + insn(code, d, s) + EXIT)

# 2. The DNS filter, from the listing recorded in jit-explorer.json. The verifier
# had widened its two context loads, so they are put back as the compiler wrote them.
def parse(text):
    op, text = int(text[1:3], 16), text[5:]
    regs = [int(r) for r in re.findall(r"\br(\d+)", text)]
    if op == 0x95: return insn(op)
    if op & 7 == 1: return insn(op, regs[0], regs[1], int(re.search(r"([+-]\d+)\)$", text)[1]))
    off = int(m[1]) if (m := re.search(r"goto pc([+-]\d+)", text)) else 0
    if op & 8: return insn(op, regs[0], regs[1], off)
    return insn(op, regs[0], 0, off, int(re.sub(r" goto.*", "", text).split()[-1], 0))

dns = next(p for p in json.loads((HERE / "jit-explorer.json").read_text()) if p["name"] == "xdp_udp53")
code = [t for g in dns["groups"] for _, t in g["bpf"]]
code = b"".join(parse(t) for t in code)
code = code.replace(insn(0x79, 2, 1, 8), insn(0x61, 2, 1, 4)).replace(insn(0x79, 3, 1, 0), insn(0x61, 3, 1, 0))
add("dns", code, XDP)

# 3. A loop whose body, from the jump's target up to the jump, is `body` bytes of x86.
def filler(n):
    """n bytes of x86: additions of a constant (4 bytes) and of a register (3)."""
    threes_ = -n % 4
    return [insn(0x0f, 3, 4)] * threes_ + [insn(0x07, 3, imm=5)] * ((n - 3 * threes_) // 4)

for body in range(110, 135):
    # the step `r1 += r5` is 3 bytes and the comparison with 0 is 3 more
    inside = b"".join(filler(body - 6)) + insn(0x0f, 1, 5)
    start = insn(0xb7, 1, imm=2) + insn(0xb7, 3) + insn(0xb7, 4, imm=5) + insn(0xb7, 5, imm=-1)
    add(f"loop {body}", start + inside + insn(0x55, 1, 0, -(len(inside) // 8) - 1, 0) + EXIT)

# 4. Jumps in a chain: each reaches past the next one, and fits in its short form
# only once the next one has shrunk, so one of them settles in each pass.
for count in (14, 20):
    tail, block = filler(35), filler(49)     # 35 + 49 + 10 + 35 = 129 bytes
    items, target = [], {}
    for i in range(count):
        items.append(("jump", i))
        items += [("x", x) for x in tail]
        if i: target[i - 1] = len(items)
        items += [("x", x) for x in block]
    items += [("x", x) for x in tail]
    target[count - 1] = len(items)
    code = insn(0x61, 6, 1) + insn(0xb7, 3) + insn(0xb7, 4, imm=5)
    for at, (what, x) in enumerate(items):
        code += insn(0x15, 6, 0, target[x] - at - 1, x + 1) if what == "jump" else x
    add(f"chain {count}", code + EXIT)

# 5. Random programs of the instructions that jit.mjs translates.
rng = random.Random(2)
CONST = [0, 1, -1, 2, 5, 127, 128, 129, -128, -129, 255, 65535, 1000, 99999, -99999]
for n in range(100):
    ptr = rng.choice([0, 2, 3, 4, 5, 7, 8, 9])
    free = [r for r in range(10) if r != ptr]
    code = [insn(0x61, 6, 1)]
    code += [insn(0xb7, r, imm=rng.choice(CONST)) if rng.random() < .5 else insn(0xbf, r, 6) for r in free if r != 6]
    code += [insn(0xbf, ptr, 10), insn(0x07, ptr, imm=-8), insn(0x7b, 10, rng.choice(free), -8)]
    for _ in range(rng.choice([10, 25, 40])):
        d, s, k = rng.choice(free), rng.choice(free), rng.choice(CONST)
        wide = rng.choice([7, 7, 7, 4])
        kind = rng.random()
        if kind < .3: code.append(insn(rng.choice([0x00, 0x10, 0x40, 0x50, 0xa0, 0xb0]) | 8 | wide, d, s))
        elif kind < .55: code.append(insn(rng.choice([0x00, 0x10, 0x40, 0x50, 0xa0, 0xb0]) | wide, d, imm=k))
        elif kind < .65: code.append(insn(rng.choice([0x60, 0x70, 0xc0]) | wide, d, imm=rng.choice([1, 2, 13, 31])))
        elif kind < .8:
            size, op = rng.choice([(1, 0x71), (2, 0x69), (4, 0x61), (8, 0x79)])
            at = rng.randrange(0, 8, size)
            code.append(insn(op, d, ptr, at) if rng.random() < .5 else insn(op, d, 10, at - 8))
        elif kind < .85: code.append(insn(0x7b, 10, s, -8))
        else:
            op = rng.choice([0x10, 0x20, 0x30, 0x50, 0xa0, 0xb0, 0x60, 0x70, 0xc0, 0xd0]) | 5
            code.append((op | 8, d, s, 0) if rng.random() < .5 else (op, d, 0, k))
    code.append(insn(0xb7, 0, imm=1))
    for i, c in enumerate(code):
        if isinstance(c, tuple):
            op, d, s, k = c
            code[i] = insn(op, d, s, rng.randrange(0, len(code) - i), k)
    add(f"random {n}", b"".join(code) + insn(0x95))

# 6. Three instructions that the kernel rewrites before it compiles them.
add("rewrites", insn(0x61, 6, 1, 4)                         # r6 = ctx->data_end
    + insn(0xb7, 1, imm=7) + insn(0xb7, 2, imm=3)
    + insn(0x3f, 1, 2)                                      # r1 /= r2
    + insn(0x63, 10, 1, -4) + insn(0xbf, 2, 10) + insn(0x07, 2, imm=-4)
    + insn(0x18, 1, 1) + insn(0) + insn(0x85, imm=1)        # bpf_map_lookup_elem
    + EXIT, XDP, entries=512)

Path(sys.argv[1]).write_bytes(b"".join(out))
print(len(out), "programs")
