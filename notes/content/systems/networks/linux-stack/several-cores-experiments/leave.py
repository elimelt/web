"""One server of an SO_REUSEPORT group leaves. Who notices?

Clients are made by hand: this program writes their frames into the far end of
a veth pair and reads what comes back, so that a client can stop in the middle
of its handshake. The kernel under test is the one that receives them.

  ip netns exec several-cores python3 leave.py <folder of build.sh> > leave.json
"""
import ctypes
import json
import os
import platform
import random
import select
import socket
import struct
import subprocess
import sys

US, THEM = "10.0.1.1", "10.0.1.2"
ACK, SYN, RST, PSH = 16, 2, 4, 8
OBJ = os.path.join(sys.argv[1], "hash.bpf.o")
BPFTOOL = os.environ.get("BPFTOOL", "/usr/lib/linux-tools/6.8.0-163-generic/bpftool")
random.seed(5)


def mac(dev):
    return bytes.fromhex(open(f"/sys/class/net/{dev}/address").read().strip().replace(":", ""))


wire = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(0x0800))
wire.bind(("in1", 0))
wire.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 8 << 20)
ETH = mac("in0") + mac("in1") + b"\x08\x00"
subprocess.run(["ip", "neigh", "replace", THEM, "dev", "in0", "lladdr", open("/sys/class/net/in1/address").read().strip()], check=True)


def checksum(data):
    data += b"\0" * (len(data) % 2)
    s = sum(struct.unpack(f"!{len(data) // 2}H", data))
    s = (s >> 16) + (s & 0xFFFF)
    return ~(s + (s >> 16)) & 0xFFFF


def send(proto, l4, at):
    ends = socket.inet_aton(THEM) + socket.inet_aton(US)
    c = checksum(ends + struct.pack("!BBH", 0, proto, len(l4)) + l4)
    l4 = l4[:at] + struct.pack("!H", c) + l4[at + 2:]
    ip = struct.pack("!BBHHHBBH", 0x45, 0, 20 + len(l4), 0, 0, 64, proto, 0) + ends
    ip = ip[:10] + struct.pack("!H", checksum(ip)) + ip[12:]
    wire.send(ETH + ip + l4)


def tcp(port, to, seq, ack, flags, data=b""):
    send(6, struct.pack("!HHIIBBHHH", port, to, seq, ack, 5 << 4, flags, 65535, 0, 0) + data, 16)


def udp(port, to, data):
    send(17, struct.pack("!HHHH", port, to, 8 + len(data), 0) + data, 6)


def replies(wait=0.05):
    """[(client port, flags, seq)] of every TCP segment the server side sent."""
    out = []
    while select.select([wire], [], [], wait)[0]:
        f, addr = wire.recvfrom(2048)
        if addr[2] != socket.PACKET_OUTGOING and f[23] == 6:
            _, port, seq, _, _, flags = struct.unpack_from("!HHIIBB", f, 34)
            out.append((port, flags, seq))
    return out


class Attr(ctypes.Structure):
    _fields_ = [("path", ctypes.c_uint64), ("fd", ctypes.c_uint32), ("flags", ctypes.c_uint32)]


def watch_hash(sock, pinned):
    path = ctypes.create_string_buffer(pinned.encode())
    attr = Attr(ctypes.addressof(path), 0, 0)
    fd = ctypes.CDLL(None, use_errno=True).syscall(321, 7, ctypes.byref(attr), ctypes.sizeof(attr))  # BPF_OBJ_GET
    if fd < 0:
        raise OSError(ctypes.get_errno(), "BPF_OBJ_GET")
    sock.setsockopt(socket.SOL_SOCKET, 52, fd)  # SO_ATTACH_REUSEPORT_EBPF


def hashes():
    # reads the array that hash.bpf.c fills
    rows = json.loads(subprocess.run([BPFTOOL, "-j", "map", "dump", "pinned", "/tmp/sc-bpf/maps/hashes"], check=True, capture_output=True).stdout)
    return {r["formatted"]["key"]: r["formatted"]["value"] for r in rows if r["formatted"]["value"]}


def group(kind, port, n):
    out = []
    for i in range(n):
        s = socket.socket(socket.AF_INET, kind)
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEPORT, 1)
        s.bind((US, port))
        if kind == socket.SOCK_STREAM:
            s.listen(1024)
        s.setblocking(False)
        if i == 0:
            watch_hash(s, "/tmp/sc-bpf/note")
        out.append(s)
    return out


def udp_run(n, flows, port):
    """Which server gets each flow, before and after servers leave one by one."""
    alive = dict(enumerate(group(socket.SOCK_DGRAM, port, n)))
    ports = random.sample(range(10000, 60000), flows)
    steps, left = [], None
    while alive:
        got = {}
        for p in ports:
            udp(p, port, b"x")
        select.select([], [], [], 0.05)
        for i, s in alive.items():
            while True:
                try:
                    got[s.recvfrom(16)[1][1]] = i
                except BlockingIOError:
                    break
        steps.append({"left": left, "server": [got.get(p) for p in ports]})
        left = random.choice(sorted(alive))
        alive.pop(left).close()
    h = hashes()
    return {"servers": n, "hash": [h[p] for p in ports], "steps": steps}


def tcp_run(n, flows, port, migrate):
    """Clients in three states when one server closes its listening socket."""
    open("/proc/sys/net/ipv4/tcp_migrate_req", "w").write(str(migrate))
    alive = dict(enumerate(group(socket.SOCK_STREAM, port, n)))
    ports = random.sample(range(10000, 60000), flows)
    state = {p: ("accepted", "waiting", "half")[i % 3] for i, p in enumerate(ports)}
    order = sorted(ports, key=lambda p: ("accepted", "waiting", "half").index(state[p]))
    server, their = {}, {}
    kept = []

    def accept_all():
        got = {}
        for i, s in alive.items():
            while True:
                try:
                    c, (_, p) = s.accept()
                except BlockingIOError:
                    break
                got[p] = i
                kept.append(c)
        return got

    for p in order:
        tcp(p, port, 1000, 0, SYN)
    for p, flags, seq in replies():
        their[p] = seq + 1
    for p in order:
        if state[p] == "accepted":
            tcp(p, port, 1001, their[p], ACK)
    replies()
    server.update(accept_all())
    for p in order:
        if state[p] == "waiting":
            tcp(p, port, 1001, their[p], ACK)
    replies()
    gone = random.randrange(n)
    before = hashes()
    alive.pop(gone).close()
    reset = {p for p, flags, _ in replies() if flags & RST}
    for p in order:
        if state[p] == "half":
            tcp(p, port, 1001, their[p], ACK)
    reset |= {p for p, flags, _ in replies() if flags & RST}
    after = accept_all()
    for p in order:
        if p not in reset:
            tcp(p, port, 1001, their[p], ACK | PSH, b"hello")
    late = {p for p, flags, _ in replies() if flags & RST}
    for s in alive.values():
        s.close()
    for c in kept:
        c.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))
        c.close()
    replies()
    return {"servers": n, "gone": gone, "migrate": migrate, "flows": [
        {"hash": before[p], "state": state[p], "reset": p in reset or p in late, "server": server.get(p, after.get(p))} for p in ports]}


subprocess.run("mkdir -p /tmp/sc-bpf; mountpoint -q /tmp/sc-bpf || mount -t bpf bpf /tmp/sc-bpf; rm -rf /tmp/sc-bpf/note /tmp/sc-bpf/maps", shell=True, check=True)
subprocess.run([BPFTOOL, "prog", "load", OBJ, "/tmp/sc-bpf/note", "type", "sk_reuseport", "pinmaps", "/tmp/sc-bpf/maps"], check=True)
try:
    port = iter(range(7000, 8000))
    out = {"kernel": platform.release(),
           "udp": [udp_run(n, 200, next(port)) for n in (2, 3, 4, 5, 8, 13)],
           "tcp": [tcp_run(n, 90, next(port), m) for m in (0, 1) for n in (2, 3, 4, 4, 4, 8)]}
    print(json.dumps(out, separators=(",", ":")))
finally:
    subprocess.run("rm -rf /tmp/sc-bpf/note /tmp/sc-bpf/maps; umount /tmp/sc-bpf", shell=True)
