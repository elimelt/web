# Which of a program, its map and its link the kernel keeps, and whether the
# program still counts packets, in every state a loader can leave them in.
# ./sandbox.sh python3 lifetime.py > lifetime.jsonl   (root, two minutes)
#
# States: attached through a link or over netlink; any set of pins; the loader
# running or killed; the attachment in place or taken off by force. Then twenty
# random walks through the same actions, to see that order doesn't matter.
import ctypes, itertools, json, os, random, signal, socket, struct, sys, time

libc = ctypes.CDLL(None, use_errno=True)
KINDS = ("link", "prog", "map")
GET_BY_ID = {"prog": 13, "map": 14, "link": 30}

def insn(op, dst=0, src=0, off=0, imm=0):
    return struct.pack("BBhi", op, src << 4 | dst, off, imm)

def bpf(cmd, fmt, *args):
    b = ctypes.create_string_buffer(struct.pack(fmt, *args), 144)
    r = libc.syscall(321, cmd, b, 144)
    if r < 0:
        e = ctypes.get_errno()
        raise OSError(e, os.strerror(e))
    return r

def buf(b):
    return ctypes.create_string_buffer(b, len(b))

def pin(fd, path):
    p = buf(path.encode() + b"\0")
    bpf(6, "QI", ctypes.addressof(p), fd)

def id_of(fd):
    out = ctypes.create_string_buffer(256)
    bpf(15, "IIQ", fd, 256, ctypes.addressof(out))
    return struct.unpack_from("II", out)[1]  # link and prog and map info all start: type, id

def netlink_xdp(ifindex, fd):
    """What `ip link set dev X xdpgeneric ...` sends; fd -1 is `off`."""
    s = socket.socket(16, 3, 0)
    a = struct.pack("HHi", 8, 1, fd) + struct.pack("HHI", 8, 3, 2)
    body = struct.pack("BBHiII", 0, 0, 0, ifindex, 0, 0) + struct.pack("HH", 4 + len(a), 43 | 0x8000) + a
    s.send(struct.pack("IHHII", 16 + len(body), 19, 5, 1, 0) + body)
    e = -struct.unpack_from("i", s.recv(4096), 16)[0]
    if e: raise OSError(e, os.strerror(e))

def load(how):
    m = bpf(0, "IIII", 2, 4, 8, 1)
    code = buf(insn(0x18, 1, 2, 0, m) + insn(0) + insn(0xb7, 2, imm=1) + insn(0xdb, 1, 2) + insn(0xb7, 0, imm=2) + insn(0x95))
    gpl = buf(b"GPL\0")
    p = bpf(5, "IIQQ", 6, len(code) // 8, ctypes.addressof(code), ctypes.addressof(gpl))
    if how == "netlink":
        netlink_xdp(1, p)
        return {"prog": p, "map": m}
    return {"link": bpf(28, "IIII", p, 1, 37, 2), "prog": p, "map": m}

def packets(ids):
    """Twenty packets on lo; how many did the map count?"""
    try: m = bpf(14, "I", ids["map"])
    except OSError: m = None
    def read():
        k, v = buf(bytes(4)), buf(bytes(8))
        bpf(1, "IIQQ", m, 0, ctypes.addressof(k), ctypes.addressof(v))
        return struct.unpack("Q", v)[0]
    before = read() if m else 0
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    for _ in range(10): s.sendto(b"x", ("127.0.0.1", 9))
    n = read() - before if m else 0
    if m: os.close(m)
    return n

class Loader:
    def __init__(self, how, pins=()):
        self.how, self.pins, self.off = how, set(), False
        r, w = os.pipe()
        self.pid = os.fork()
        if self.pid == 0:
            os.close(r)
            fds = load(how)
            for x in pins: pin(fds[x], f"/sys/fs/bpf/{x}")
            os.write(w, json.dumps({k: id_of(f) for k, f in fds.items()}).encode())
            os.close(w)
            time.sleep(1000)
        os.close(w)
        self.ids = json.loads(os.read(r, 500))
        os.close(r)
        self.pins |= set(pins)

    def kill(self):
        os.kill(self.pid, signal.SIGKILL)
        os.waitpid(self.pid, 0)
        self.pid = None

    def pin(self, x):  # what bpftool does: open by id, pin
        fd = bpf(GET_BY_ID[x], "I", self.ids[x])
        pin(fd, f"/sys/fs/bpf/{x}")
        os.close(fd)
        self.pins.add(x)

    def unpin(self, x):
        os.unlink(f"/sys/fs/bpf/{x}")
        self.pins.remove(x)

    def detach(self):
        if self.how == "link":  # bpftool link detach
            fd = bpf(30, "I", self.ids["link"])
            bpf(34, "I", fd)
            os.close(fd)
        else:  # ip link set dev lo xdpgeneric off
            netlink_xdp(1, -1)
        self.off = True

    def loaded(self):
        time.sleep(0.4)  # objects are freed a grace period after the last reference
        out = []
        for x, i in self.ids.items():
            try: os.close(bpf(GET_BY_ID[x], "I", i))
            except FileNotFoundError: continue
            out.append(x)
        return out

    def row(self, **more):
        loaded = self.loaded()
        return dict(attach=self.how, loader=bool(self.pid), pins=[k for k in KINDS if k in self.pins], off=self.off,
                    loaded=loaded, counted=packets(self.ids), **more)

    def end(self):
        if self.pid: self.kill()
        for x in list(self.pins): self.unpin(x)
        if self.how == "netlink" and not self.off: netlink_xdp(1, -1)
        assert any(not self.loaded() for _ in range(10)), "not freed"

def main():
    say = lambda r: print(json.dumps(r), flush=True)
    for how in ("link", "netlink"):
        kinds = KINDS if how == "link" else KINDS[1:]
        for n in range(len(kinds) + 1):
            for pins in itertools.combinations(kinds, n):
                for off, kill in itertools.product((False, True), repeat=2):
                    l = Loader(how, pins)
                    if off: l.detach()
                    if kill: l.kill()
                    say(l.row())
                    l.end()
    rng = random.Random(1)
    for walk in range(20):
        l = Loader(rng.choice(("link", "netlink")))
        for step in range(6):
            loaded = l.loaded()
            can = [("pin", x) for x in loaded if x not in l.pins] + [("unpin", x) for x in l.pins]
            if l.pid: can.append(("kill",))
            if not l.off and ("link" in loaded if l.how == "link" else True): can.append(("detach",))
            if not can: break
            act = rng.choice(sorted(can))
            getattr(l, act[0])(*act[1:])
            say(l.row(walk=walk, action=" ".join(act)))
        l.end()

if __name__ == "__main__": main()
