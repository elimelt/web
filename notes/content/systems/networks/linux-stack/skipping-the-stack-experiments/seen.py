#!/usr/bin/env python3
"""What each way out of the receive path leaves undone, by sending the same few
packets at every exit and looking where they left a trace. Counts, not times.
    ./setup.sh plain; ./seen.py <build dir> > seen.jsonl
After ./setup.sh without "plain", sk1 is polled every 100 us and UDP_GRO has several packets to merge:
    ./setup.sh; ./seen.py <build dir> recv_gro > seen-merged.jsonl"""
import json, os, re, select, socket, struct, subprocess as sp, sys, time

NS = os.environ.get("NS", "skip"); B = os.path.abspath(sys.argv[1]); PORT = 9000; N = 100
EXITS = sys.argv[2:] or "none xdp_drop tc_drop raw_drop input_drop sock_filter xsk recv recvmmsg recv_gro".split()

def enter(ns):
    fd = os.open(f"/run/netns/{NS}-{ns}", os.O_RDONLY)
    os.setns(fd, os.CLONE_NEWNET); os.close(fd)

def csum(b):
    b += b"\0" * (len(b) % 2); s = sum(struct.unpack(f"!{len(b)//2}H", b))
    while s >> 16: s = (s & 0xffff) + (s >> 16)
    return 0xffff & ~s

SRC, DST = socket.inet_aton("10.7.0.1"), socket.inet_aton("10.7.0.2")
def ip(payload, ident=0, frag=0):
    h = struct.pack("!BBHHHBBH4s4s", 0x45, 0, 20 + len(payload), ident, frag, 64, 17, 0, SRC, DST)
    return bytes.fromhex("020000000002" "020000000001" "0800") + h[:10] + struct.pack("!H", csum(h)) + h[12:] + payload
def udp(data, port=PORT, bad=0):
    n = 8 + len(data); h = struct.pack("!HHHH", 12345, port, n, 0)
    c = csum(SRC + DST + struct.pack("!BBH", 0, 17, n) + h + data) or 0xffff
    return h[:6] + struct.pack("!H", c ^ bad) + data

big = udp(b"x" * 2952)              # one datagram in two fragments
PROBES = {
    "plain": [ip(udp(b"x" * 18))] * N,
    "fragments": [f for i in range(N) for f in (ip(big[:1480], i + 1, 0x2000), ip(big[1480:], i + 1, 185))],
    "badsum": [ip(udp(b"x" * 18, bad=0x0101))] * N,
}

def nstat():
    out = {}
    for f in ("snmp", "netstat"):
        rows = [l.split() for l in open(f"/proc/thread-self/net/{f}")]
        for names, vals in zip(rows[::2], rows[1::2]):
            out.update({names[0][:-1] + k: int(v) for k, v in zip(names[1:], vals[1:])})
    return out
def link():
    l = next(l for l in open("/proc/thread-self/net/dev") if "sk1:" in l); return int(l.split(":")[1].split()[1])

enter("tx"); tx = socket.socket(socket.AF_PACKET, socket.SOCK_RAW); tx.bind(("sk0", 0)); enter("rx")
result = []
for turn, x in enumerate(EXITS):
    for probe, frames in PROBES.items():
        hold = sp.Popen([f"{B}/ladder", "recv" if x == "none" else x, "hold"], cwd=B, stdin=sp.PIPE, stdout=sp.PIPE, text=True) if x != "none" else None
        if hold: assert hold.stdout.readline() == "ready\n", x
        # What tcpdump opens: a packet socket for every protocol on this device.
        tap = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(3)); tap.bind(("sk1", 3)); tap.setsockopt(1, 8, 1 << 22)
        a, la = nstat(), link()
        for f in frames:
            if probe == "fragments":   # a fresh datagram number, so no exit meets another's leftovers
                h = bytearray(f[14:34]); h[4] = turn + 1; h[10:12] = b"\0\0"; h[10:12] = struct.pack("!H", csum(bytes(h))); f = f[:14] + bytes(h) + f[34:]
            tx.send(f)
        time.sleep(0.3); b, lb = nstat(), link(); taps = 0
        while select.select([tap], [], [], 0)[0]:
            p = tap.recv(4096); taps += p[12:14] == b"\x08\0" and p[23] == 17
        tap.close(); got = None
        if hold: got = int(hold.communicate(input="")[0])
        d = {k: b[k] - a.get(k, 0) for k in b if b[k] != a.get(k, 0) and k.startswith(("IpIn", "IpReasm", "UdpIn", "UdpNo", "UdpSnd", "UdpRcv", "IcmpOutDest"))}
        result.append({"exit": x, "probe": probe, "sent": len(frames), "interface": lb - la, "tap": taps, "delivered": got, **d})
        print(json.dumps(result[-1]), flush=True)
