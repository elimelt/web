"""Records what two Linux routers do to IPv4 packets, in network namespaces.

    h1 --- r1 --(link A)-- r2 --(link B)-- h2

Run as root:  python3 router_packets.py > router_packets.json
Writes: h1's routing table, one UDP header before and after r1, the fragments
that arrive for a grid of datagram sizes and MTUs, and what h2's socket
receives when one fragment is missing or the order is reversed.
"""
import ctypes, json, os, platform, socket, struct, subprocess, sys, time

P = "inetw-"
HOSTS = ["h1", "r1", "r2", "h2"]
SRC, DST, PORT = "128.13.42.7", "198.51.100.9", 9000
IP_MTU_DISCOVER, IP_PMTUDISC_DONT = 10, 0
libc = ctypes.CDLL(None, use_errno=True)


def sh(cmd):
    return subprocess.run(cmd, shell=True, check=True, capture_output=True, text=True).stdout


def ip(ns, args):
    return sh(f"ip -n {P}{ns} {args}")


def enter(ns):
    fd = os.open(f"/run/netns/{P}{ns}", os.O_RDONLY)
    assert libc.setns(fd, 0x40000000) == 0
    os.close(fd)


def in_ns(ns, make):
    """A socket stays in the namespace where it was made."""
    home = os.open("/proc/self/ns/net", os.O_RDONLY)
    enter(ns)
    try:
        return make()
    finally:
        libc.setns(home, 0x40000000)
        os.close(home)


def tap(ns, dev):
    s = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(0x0003))
    s.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 1 << 22)
    s.bind((dev, 0x0003))
    s.settimeout(0.05)
    return s


def drain(s, outgoing=False):
    """The IPv4/UDP packets seen since the last call."""
    out = []
    while True:
        try:
            frame, addr = s.recvfrom(65535)
        except (TimeoutError, socket.timeout):
            return out
        ipv4 = frame[12:14] == b"\x08\x00" and frame[23] == 17
        if ipv4 and (addr[2] == socket.PACKET_OUTGOING) == outgoing:
            out.append(frame[14:])


def fields(p):
    total, ident, off = struct.unpack("!HHH", p[2:8])
    return {"total": total, "offset": off & 0x1FFF, "mf": off >> 13 & 1}


def setup():
    teardown()
    for h in HOSTS:
        sh(f"ip netns add {P}{h}")
        ip(h, "link set lo up")
    for a, da, b, db in [("h1", "eth0", "r1", "left"), ("r1", "right", "r2", "left"), ("r2", "right", "h2", "eth0")]:
        ip(a, f"link add {da} mtu 9000 type veth peer name {db} mtu 9000 netns {P}{b}")
    for h, dev, addr in [("h1", "eth0", SRC + "/24"), ("r1", "left", "128.13.42.1/24"), ("r1", "right", "192.0.2.1/30"),
                         ("r2", "left", "192.0.2.2/30"), ("r2", "right", "198.51.100.1/24"), ("h2", "eth0", DST + "/24")]:
        ip(h, f"addr add {addr} dev {dev}")
        ip(h, f"link set {dev} up")
    ip("h1", "route add default via 128.13.42.1")
    ip("r1", "route add 198.51.100.0/24 via 192.0.2.2")
    ip("r2", "route add 128.13.42.0/24 via 192.0.2.1")
    ip("h2", "route add default via 198.51.100.1")
    for r in ("r1", "r2"):
        sh(f"ip netns exec {P}{r} sysctl -qw net.ipv4.ip_forward=1")


def teardown():
    for h in HOSTS:
        subprocess.run(f"ip netns del {P}{h}", shell=True, capture_output=True)


def udp(ns, dont_fragment=False):
    def make():
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        if not dont_fragment:
            s.setsockopt(socket.IPPROTO_IP, IP_MTU_DISCOVER, IP_PMTUDISC_DONT)
        return s
    return in_ns(ns, make)


def main():
    setup()
    out = {"kernel": platform.release()}
    out["ip route"] = ip("h1", "route").splitlines()
    out["ip route get"] = {a: ip("h1", f"route get {a}").splitlines()[0].strip() for a in ("128.13.42.200", DST)}

    before, after = in_ns("r1", lambda: tap("r1", "left")), in_ns("r1", lambda: tap("r1", "right"))
    link_a, link_b = in_ns("r2", lambda: tap("r2", "left")), in_ns("h2", lambda: tap("h2", "eth0"))
    sink = udp("h2"); sink.bind((DST, PORT)); sink.settimeout(0.05)

    plain = udp("h1", dont_fragment=True)          # what an ordinary Linux socket sends
    plain.sendto(b"hello", (DST, PORT)); time.sleep(0.2)
    b, a, _ = drain(before)[-1], drain(after, outgoing=True)[-1], drain(link_a)
    out["header"] = {"before": b[:20].hex(), "after": a[:20].hex(), "at h2": drain(link_b)[-1][:20].hex()}
    sink.recv(65535)

    s, cases = udp("h1"), []
    for mtu_a, mtu_b in [(1500, 9000), (9000, 1500), (1500, 1500), (1500, 1400), (1400, 1500), (1500, 1492), (1500, 1280), (1000, 996),
                         (1500, 576), (576, 1500), (1280, 1000), (68, 9000), (2000, 700), (4000, 1501), (1500, 1476), (1499, 1498)]:
        ip("r1", f"link set right mtu {mtu_a}"); ip("r2", f"link set right mtu {mtu_b}")
        for total in (4000, 1500, 1501, 1480, 2980, 8999, 100, 3001):
            data = os.urandom(total - 28)
            s.sendto(data, (DST, PORT)); time.sleep(0.01)
            on_a, on_b = drain(link_a), drain(link_b)
            assert sink.recv(65535) == data
            cases.append({"total": total, "mtuA": mtu_a, "mtuB": mtu_b, "a": [fields(p) for p in on_a], "b": [fields(p) for p in on_b]})
    out["fragments"] = cases

    # The same datagram, cut by r1, then sent again by hand: whole, reversed, and with each piece missing.
    ip("r1", "link set right mtu 1500"); ip("r2", "link set right mtu 9000")
    data = os.urandom(3972)
    s.sendto(data, (DST, PORT)); time.sleep(0.1)
    pieces = drain(link_a); drain(link_b); sink.recv(65535)
    raw = in_ns("r2", lambda: socket.socket(socket.AF_INET, socket.SOCK_RAW, socket.IPPROTO_RAW))

    def replay(ident, order):
        for i in order:
            p = bytearray(pieces[i]); p[4:6] = struct.pack("!H", ident)
            raw.sendto(bytes(p), (DST, 0))
        try:
            return sink.recv(65535) == data
        except (TimeoutError, socket.timeout):
            return False

    out["reassembly"] = {"in order": replay(1, [0, 1, 2]), "reversed": replay(2, [2, 1, 0]),
                         "without 0": replay(3, [1, 2]), "without 1": replay(4, [0, 2]), "without 2": replay(5, [0, 1])}
    json.dump(out, sys.stdout, separators=(",", ":")); print()


if __name__ == "__main__":
    try:
        main()
    finally:
        teardown()
