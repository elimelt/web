"""Independent reference for the EncapStack figure.

Builds Ethernet II / IPv4 / UDP or TCP / DNS or HTTP frames with struct and
zlib, the way a packet tool would, and writes them to frames.json. The
figure's TypeScript model must reproduce every frame byte for byte.

    python3 reference.py > frames.json
"""
import json
import random
import struct
import zlib

SRC_IP = bytes([192, 0, 2, 10])
DST_IP = bytes([198, 51, 100, 53])
SRC_MAC = bytes.fromhex("02000000000a")
DST_MAC = bytes.fromhex("0200000000fe")
SRC_PORT = 52113


def csum(b: bytes) -> int:
    if len(b) % 2:
        b += b"\0"
    s = sum(struct.unpack("!%dH" % (len(b) // 2), b))
    while s >> 16:
        s = (s & 0xFFFF) + (s >> 16)
    return ~s & 0xFFFF


def pseudo(proto, length):
    return SRC_IP + DST_IP + struct.pack("!BBH", 0, proto, length)


def udp(dport, payload):
    length = 8 + len(payload)
    hdr = struct.pack("!HHHH", SRC_PORT, dport, length, 0)
    c = csum(pseudo(17, length) + hdr + payload) or 0xFFFF
    return struct.pack("!HHHH", SRC_PORT, dport, length, c) + payload


def tcp(dport, payload):
    flags = 0x18 if payload else 0x10
    def hdr(c):
        return struct.pack("!HHIIBBHHH", SRC_PORT, dport, 0x3A9F61C2, 0x8B14D7E0, 5 << 4, flags, 64240, c, 0)
    c = csum(pseudo(6, 20 + len(payload)) + hdr(0) + payload)
    return hdr(c) + payload


def ipv4(proto, payload):
    def hdr(c):
        return struct.pack("!BBHHHBBH4s4s", 0x45, 0, 20 + len(payload), 0x4D2E, 0x4000, 64, proto, c, SRC_IP, DST_IP)
    return hdr(csum(hdr(0))) + payload


def ether(etype, payload):
    f = DST_MAC + SRC_MAC + struct.pack("!H", etype) + payload
    f = f.ljust(60, b"\0")
    return f + struct.pack("<I", zlib.crc32(f))


def dns(name, qid=0x1A2B):
    q = b"".join(bytes([len(l)]) + l.encode() for l in name.split(".")) + b"\0"
    return struct.pack("!HHHHHH", qid, 0x0100, 1, 0, 0, 0) + q + struct.pack("!HH", 1, 1)


def http(path):
    return f"GET {path} HTTP/1.1\r\nHost: example.com\r\n\r\n".encode()


rng = random.Random(461)
out = {"random": [], "stacks": []}
for i in range(60):
    n = rng.choice([0, 1, 2, 5, 17, 18, 31, 46, rng.randrange(0, 1473)])
    payload = bytes(rng.randrange(256) for _ in range(n))
    transport = rng.choice(["udp", "tcp"])
    dport = rng.randrange(1, 65536)
    seg = udp(dport, payload) if transport == "udp" else tcp(dport, payload)
    frame = ether(0x0800, ipv4(17 if transport == "udp" else 6, seg))
    out["random"].append({"transport": transport, "port": dport, "payload": payload.hex(), "frame": frame.hex()})

for name in ["example.com", "a.io", "www.cs.washington.edu"]:
    q = dns(name)
    out["stacks"].append({"stack": "dns,udp,ipv4,ethernet", "name": name, "path": "/", "frame": ether(0x0800, ipv4(17, udp(53, q))).hex()})
    out["stacks"].append({"stack": "dns,tcp,ipv4,ethernet", "name": name, "path": "/", "frame": ether(0x0800, ipv4(6, tcp(53, struct.pack("!H", len(q)) + q))).hex()})
for path in ["/", "/index.html", "/a?b=c"]:
    out["stacks"].append({"stack": "http,tcp,ipv4,ethernet", "name": "example.com", "path": path, "frame": ether(0x0800, ipv4(6, tcp(80, http(path)))).hex()})
# Incomplete stacks: the top layer's demultiplexing field is zero.
out["stacks"].append({"stack": "udp,ipv4,ethernet", "name": "example.com", "path": "/", "frame": ether(0x0800, ipv4(17, udp(0, b""))).hex()})
out["stacks"].append({"stack": "tcp,ipv4,ethernet", "name": "example.com", "path": "/", "frame": ether(0x0800, ipv4(6, tcp(0, b""))).hex()})
out["stacks"].append({"stack": "ipv4,ethernet", "name": "example.com", "path": "/", "frame": ether(0x0800, ipv4(0, b"")).hex()})
out["stacks"].append({"stack": "ethernet", "name": "example.com", "path": "/", "frame": ether(0, b"").hex()})
# The UDP note's example datagram: a 29-byte query, checksum 0x5dd1.
out["udp_note_datagram"] = udp(53, dns("example.com")).hex()
print(json.dumps(out, indent=1))
