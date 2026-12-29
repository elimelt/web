"""Records what Linux does with one DNS question, as sent and altered.

Two network namespaces joined by a veth pair:

    udp-asker 192.0.2.10  ----  udp-server 198.51.100.53

On the server, one socket is bound to port 53 for anybody, and one to port
41873 and connected to 203.0.113.9 port 53, as a name server's own question
to another one would be. First ask.py's question is captured on its way.
Then altered copies are sent through a raw socket, and for each one the
script notes which socket read what, whether an ICMP message came back, and
which of the kernel's counters rose.

Run as root:  python3 record.py > record.json
"""

import ctypes
import json
import os
import platform
import random
import socket
import struct
import subprocess
import time

from ask import dns_query

A, S, OTHER = "192.0.2.10", "198.51.100.53", "203.0.113.9"
ASKER, SERVER = "udp-asker", "udp-server"
PORT, OWN = 52113, 41873
libc = ctypes.CDLL(None, use_errno=True)


def sh(cmd):
    subprocess.run(cmd, shell=True, check=True, stdout=subprocess.DEVNULL)


def enter(name):
    fd = os.open(f"/run/netns/{name}", os.O_RDONLY)
    if libc.setns(fd, 0x40000000):
        raise OSError(ctypes.get_errno(), "setns")
    os.close(fd)


def setup():
    sh(f"ip netns add {ASKER}; ip netns add {SERVER}")
    sh(f"ip -n {ASKER} link add u0 type veth peer name u1 netns {SERVER}")
    for ns, dev, addrs, gw in ((ASKER, "u0", [A + "/24", "198.51.100.1/24"], None),
                               (SERVER, "u1", [S + "/24"], "198.51.100.1")):
        for a in addrs:
            sh(f"ip -n {ns} addr add {a} dev {dev}")
        sh(f"ip -n {ns} link set {dev} up; ip -n {ns} link set lo up")
        sh(f"ip netns exec {ns} ethtool -K {dev} tx off")
        if gw:
            sh(f"ip -n {ns} route add default via {gw}")
    for key, value in (("all/rp_filter", 0), ("default/rp_filter", 0), ("u1/rp_filter", 0)):
        sh(f"ip netns exec {SERVER} sh -c 'echo {value} > /proc/sys/net/ipv4/conf/{key}'")
    for key, value in (("icmp_ratelimit", 0), ("icmp_msgs_per_sec", 100000), ("icmp_msgs_burst", 10000)):
        sh(f"ip netns exec {SERVER} sh -c 'echo {value} > /proc/sys/net/ipv4/{key}'")


def teardown():
    for ns in (ASKER, SERVER):
        subprocess.run(["ip", "netns", "del", ns], stderr=subprocess.DEVNULL)


def fold(data):
    data += b"\0" * (len(data) % 2)
    total = sum(struct.unpack(f"!{len(data) // 2}H", data))
    while total > 0xFFFF:
        total = (total & 0xFFFF) + (total >> 16)
    return total


def checksum(src, dst, udp):
    pseudo = src + dst + struct.pack("!2H", 17, struct.unpack("!H", udp[4:6])[0])
    n = struct.unpack("!H", udp[4:6])[0]
    body = udp[:6] + b"\0\0" + udp[8:]
    body = body[:n] if 8 <= n <= len(udp) else body
    return (~fold(pseudo + body)) & 0xFFFF or 0xFFFF


def cases(src, udp, seed=1):
    """(source, UDP bytes) pairs: chosen edits, then random ones."""
    rng = random.Random(seed)
    h = list(struct.unpack("!4H", udp[:8]))
    data = udp[8:]

    def make(src=src, sport=h[0], dport=h[1], length=h[2], data=data, check=None):
        u = struct.pack("!4H", sport, dport, length, 0) + data
        c = checksum(src, socket.inet_aton(S), u) if check is None else check
        return src, u[:6] + struct.pack("!H", c) + u[8:]

    other = socket.inet_aton(OTHER)
    bad = data.replace(b"example", b"exbmple")
    yield make()
    yield make(dport=54)
    yield make(dport=54, check=h[3])
    yield make(data=bad, check=h[3])
    yield make(data=bad, check=0)
    yield make(dport=54, check=0)
    yield make(dport=OWN)
    yield make(src=other, sport=53, dport=OWN)
    yield make(src=other, sport=54, dport=OWN)
    yield make(src=other)
    yield make(sport=0)
    yield make(dport=0)
    # two words change places, and the sum stays the same
    yield make(data=data.replace(b"xamp", b"mpxa"), check=h[3])
    for n in (0, 7, 8, 9, 20, 21, 36, 38, 0xFFFF):
        yield make(length=n)
        yield make(length=n, check=0)
    for a in ("127.0.0.1", "0.1.2.3", "224.0.0.5", "240.0.0.1", "255.255.255.255", S, "198.51.100.7", "10.0.0.1", "198.51.100.255"):
        yield make(src=socket.inet_aton(a))
    # a question whose checksum works out as zero, sent as ffff
    for x in range(0x10000):
        t = make(data=struct.pack("!H", x) + data[2:])
        if t[1][6:8] == b"\xff\xff":
            yield t
            break
    # what the connected socket takes and refuses
    for k in range(20):
        yield make(src=rng.choice([other, other, src]), sport=rng.choice([53, 53, h[0]]), dport=OWN,
                   length=rng.choice([h[2], h[2], 20]), data=rng.choice([data, bad]))
    for _ in range(400):
        s2, u = src, bytearray(udp)
        for _ in range(rng.choice([1, 1, 2, 3])):
            where = rng.choice(["src", "sport", "dport", "len", "sum", "data", "bit"])
            if where == "src":
                s2 = rng.choice([other, src, bytes(rng.randrange(256) for _ in range(4))])
            elif where == "dport":
                u[2:4] = struct.pack("!H", rng.choice([53, OWN, rng.randrange(65536)]))
            elif where == "sport":
                u[0:2] = struct.pack("!H", rng.choice([53, rng.randrange(65536)]))
            elif where == "len":
                u[4:6] = struct.pack("!H", rng.choice([rng.randrange(0, 48), rng.randrange(65536)]))
            elif where == "sum":
                u[6:8] = rng.choice([b"\0\0", b"\xff\xff"])
            elif where == "data":
                u[8 + rng.randrange(29)] = rng.randrange(256)
            else:
                u[rng.randrange(37)] ^= 1 << rng.randrange(8)
        if rng.random() < 0.6:
            u[6:8] = struct.pack("!H", checksum(s2, socket.inet_aton(S), bytes(u)))
        yield s2, bytes(u)


def counters():
    with open("/proc/self/net/snmp") as f:
        rows = [l.split() for l in f if l.startswith("Udp:")]
    d = dict(zip(rows[0][1:], map(int, rows[1][1:])))
    return {k: d[k] for k in ("InDatagrams", "NoPorts", "InErrors", "InCsumErrors")}


def main():
    teardown()
    setup()
    enter(SERVER)
    anyone = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    anyone.bind(("0.0.0.0", 53))
    own = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    own.bind(("0.0.0.0", OWN))
    own.connect((OTHER, 53))
    anyone.setblocking(False)
    own.setblocking(False)

    enter(ASKER)
    wire = socket.socket(socket.AF_PACKET, socket.SOCK_DGRAM, socket.htons(3))
    wire.bind(("u0", 3))
    wire.settimeout(0.02)
    # step 1: the question as ask.py's socket sends it
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    s.bind((A, PORT))
    s.connect((S, 53))
    s.send(dns_query("example.com", 0x1A2B))
    sent = None
    while sent is None:
        p = wire.recvfrom(2048)
        if p[1][1] == 0x0800 and p[0][9] == 17:
            sent = p[0]
    time.sleep(0.05)
    data, peer = anyone.recvfrom(2048)
    assert peer == (A, PORT) and data == sent[28:]
    s.close()

    # step 2: altered copies
    raw = socket.socket(socket.AF_INET, socket.SOCK_RAW, socket.IPPROTO_RAW)
    out = []
    enter(SERVER)
    snmp0 = counters()
    for src, udp in cases(socket.inet_aton(A), sent[20:]):
        while True:
            try:
                wire.recv(2048)
            except TimeoutError:
                break
        ip = struct.pack("!BBHHHBBH", 0x45, 0, 20 + len(udp), 1, 0, 64, 17, 0) + src + socket.inet_aton(S)
        raw.sendto(ip + udp, (S, 0))
        got, icmp = {}, None
        end = time.monotonic() + 0.015
        while time.monotonic() < end:
            for name, sock in ("anyone", anyone), ("own", own):
                try:
                    d, peer = sock.recvfrom(2048)
                    got = {"to": name, "data": d.hex(), "from": list(peer)}
                except BlockingIOError:
                    pass
            try:
                wire.settimeout(0.002)
                p, info = wire.recvfrom(2048)
                if info[1] == 0x0800 and info[2] != 4 and p[9] == 1:
                    icmp = [p[20], p[21], socket.inet_ntoa(p[16:20])]
            except TimeoutError:
                pass
        snmp = counters()
        rose = [k for k in snmp if snmp[k] > snmp0[k]]
        snmp0 = snmp
        out.append({"src": socket.inet_ntoa(src), "udp": udp.hex(), **got, "icmp": icmp, "rose": rose})
    print(json.dumps({"kernel": platform.release(), "packet": sent.hex()})[:-1] + ', "cases": [')
    print(",\n".join(json.dumps(c) for c in out) + "]}")


if __name__ == "__main__":
    try:
        main()
    finally:
        teardown()
