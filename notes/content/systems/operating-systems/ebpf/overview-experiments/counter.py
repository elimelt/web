# Count the packets that arrive on lo. Root, x86-64, Linux 5.9+.
import ctypes, os, socket, struct, sys

MAP_CREATE, MAP_LOOKUP, PROG_LOAD, OBJ_PIN, LINK_CREATE = 0, 1, 5, 6, 28
libc = ctypes.CDLL(None, use_errno=True)
keep = []

def bpf(cmd, fmt, *args):
    attr = struct.pack(fmt, *map(addr, args)).ljust(144, b"\0")
    r = libc.syscall(321, cmd, attr, 144)
    if r < 0:
        e = ctypes.get_errno()
        raise OSError(e, os.strerror(e))
    return r

def addr(a):
    """Numbers stay as they are; bytes and buffers become their address."""
    if isinstance(a, int): return a
    if isinstance(a, bytes): a = ctypes.create_string_buffer(a, len(a))
    keep.append(a)
    return ctypes.addressof(a)

def insn(op, dst=0, src=0, off=0, imm=0):
    return struct.pack("BBhi", op, src << 4 | dst, off, imm)

# An array (2) of one 8-byte value with a 4-byte index.
counts = bpf(MAP_CREATE, "IIII", 2, 4, 8, 1)

# r1 = &counts[0], in two halves
code = insn(0x18, 1, 2, imm=counts) + insn(0)
code += insn(0xb7, 2, imm=1)  # r2 = 1
code += insn(0xdb, 1, 2)      # lock *r1 += r2
code += insn(0xb7, 0, imm=2)  # r0 = XDP_PASS
code += insn(0x95)            # return r0

# Type 6 is XDP: a function that is handed a packet.
prog = bpf(PROG_LOAD, "IIQQ", 6,
           len(code) // 8, code, b"GPL\0")

# Run it (37) for each packet interface 1, lo, receives.
link = bpf(LINK_CREATE, "IIII", prog, 1, 37, 0)

for name in sys.argv[1:]:
    fd = {"map": counts, "prog": prog, "link": link}[name]
    path = f"/sys/fs/bpf/{name}\0"
    bpf(OBJ_PIN, "QI", path.encode(), fd)

# Ten datagrams to a port where nobody listens.
udp = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
for _ in range(10):
    udp.sendto(b"x", ("127.0.0.1", 9))

value = ctypes.create_string_buffer(8)
bpf(MAP_LOOKUP, "IIQQ", counts, 0, bytes(4), value)
print(struct.unpack("Q", value)[0], "packets")
