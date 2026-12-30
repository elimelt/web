# The five instructions of counter.py with one thing wrong at a time.
# refusals.py            loads each one here and prints the kernel's last words
# refusals.py --records  writes them to refusals.bin for load.c, to boot under another kernel
import ctypes, json, os, struct, sys

libc = ctypes.CDLL(None, use_errno=True)

def insn(op, dst=0, src=0, off=0, imm=0):
    return struct.pack("BBhi", op, src << 4 | dst, off, imm)

MAP = -1  # stands for the map's descriptor

def program(ref=1, off=0, back=b"", front=b"", r0=insn(0xb7, 0, imm=2), end=insn(0x95)):
    return (front + insn(0x18, 1, ref and 2, 0, MAP if ref else 0x1000) + insn(0) + insn(0xb7, 2, imm=1)
            + insn(0xdb, 1, 2, off) + back + r0 + end)

CASES = {
    "as printed": program(),
    "no return value": program(r0=b""),
    "eight bytes further": program(off=8),
    "a number for an address": program(ref=0),
    "jump back while r2 is not 0": program(back=insn(0x55, 2, 0, -2, 0)),
    "read the packet's first byte": program(front=insn(0x61, 3, 1, 0) + insn(0x71, 4, 3, 0)),
    "the same after a length check": program(front=insn(0x61, 3, 1, 0) + insn(0x61, 5, 1, 4) + insn(0xbf, 6, 3)
                                             + insn(0x07, 6, imm=1) + insn(0x2d, 6, 5, 1) + insn(0x71, 4, 3, 0)),
    "a helper for socket buffers": program(front=insn(0x85, imm=26)),
    "513 bytes of stack": program(front=insn(0xb7, 0) + insn(0x73, 10, 0, -513)),
}

def bpf(cmd, attr):
    r = libc.syscall(321, cmd, attr.ljust(144, b"\0"), 144)
    return r, ctypes.get_errno()

def load(code):
    fd, _ = bpf(0, struct.pack("IIII", 2, 4, 8, 1))
    code = code.replace(struct.pack("i", MAP), struct.pack("i", fd))
    ins, lic, log = (ctypes.create_string_buffer(b, n) for b, n in ((code, len(code)), (b"GPL\0", 4), (b"", 1 << 16)))
    a = ctypes.addressof
    r, e = bpf(5, struct.pack("IIQQIIQ", 6, len(code) // 8, a(ins), a(lic), 1, 1 << 16, a(log)))
    os.close(fd)
    if r >= 0: os.close(r)
    return "loaded" if r >= 0 else os.strerror(e), log.value.decode()

if "--records" in sys.argv:
    out = b"".join(struct.pack("48s6I", n.encode(), 6, 1, 8, 0, 0, len(c) // 8) + c for n, c in CASES.items())
    open("refusals.bin", "wb").write(out)
else:
    for name, code in CASES.items():
        verdict, log = load(code)
        print("@@", name, "|", verdict)
        if "-v" in sys.argv: print(log)
        else: print("  ", [l for l in log.splitlines() if not l.startswith(("processed", "verification time"))][-1:])
