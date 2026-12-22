"""Writes the rv-encoding test fixture: random 32-bit words with RV32I opcodes,
disassembled by llvm-mc (numeric register names, no aliases).

    python3 llvm_fixture.py ../../../../quartz-site/plugins/mdx/test/rv-encoding.fixture.json

Words llvm-mc rejects are recorded with text null. The seed is fixed so the
fixture is reproducible with the same llvm-mc version (recorded in the file).
"""
import json
import random
import subprocess
import sys

OPCODES = [0b0110111, 0b0010111, 0b1101111, 0b1100111, 0b1100011, 0b0000011,
           0b0100011, 0b0010011, 0b0110011, 0b0001111, 0b1110011]
rng = random.Random(20261222)
words = []
for i in range(3000):
    w = rng.getrandbits(32)
    op = OPCODES[i % len(OPCODES)]
    w = (w & ~0x7F) | op
    # bias toward valid funct7 for OP and shifts so most words decode
    if op in (0b0110011, 0b0010011) and rng.random() < 0.8:
        w = (w & 0x01FFFFFF) | (rng.choice([0, 0b0100000]) << 25)
    if op == 0b0001111 and rng.random() < 0.7:
        w &= ~((0b111 << 12) | (0x1F << 7) | (0x1F << 15))  # funct3, rd, rs1 = 0
        if rng.random() < 0.5:
            w &= 0x0FFFFFFF  # fm = 0000
    if op == 0b1100111 and rng.random() < 0.7:
        w &= ~(0b111 << 12)
    words.append(w & 0xFFFFFFFF)
words += [0x00000073, 0x00100073, 0x8330000F, 0x0FF0000F, 0x0000000F, 0x007302B3, 0xFFF30293, 0xFE628CE3]

lines = []
for w in words:
    b = w.to_bytes(4, "little")
    lines.append(" ".join(f"0x{x:02x}" for x in b))
# one instruction per line; llvm-mc reports invalid encodings on stderr by line number
proc = subprocess.run(["llvm-mc", "--disassemble", "-triple=riscv32", "-M", "numeric", "-M", "no-aliases"],
                      input="\n".join(lines) + "\n", capture_output=True, text=True)
invalid = set()
for ln in proc.stderr.splitlines():
    parts = ln.split(":")
    if len(parts) > 3 and "invalid instruction encoding" in ln:
        invalid.add(int(parts[1]) - 1)
out = [l.strip() for l in proc.stdout.splitlines() if l.strip() and not l.strip().startswith(".text")]
texts = []
it = iter(out)
for i, w in enumerate(words):
    if i in invalid:
        texts.append(None)
    else:
        texts.append(" ".join(next(it).replace("\t", " ").split()))
assert next(it, None) is None, "stdout and inputs out of step"
version = subprocess.run(["llvm-mc", "--version"], capture_output=True, text=True).stdout
version = next((l.strip() for l in version.splitlines() if "version" in l), "")
with open(sys.argv[1], "w") as fh:
    fh.write(json.dumps({"tool": "llvm-mc --disassemble -triple=riscv32 -M numeric -M no-aliases", "version": version})[:-1])
    fh.write(', "cases": [\n')
    fh.write(",\n".join(json.dumps([w, t]) for w, t in zip(words, texts)))
    fh.write("\n]}\n")
print(len(words), "words,", len(invalid), "invalid")
