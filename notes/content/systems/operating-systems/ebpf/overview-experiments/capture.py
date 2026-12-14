#!/usr/bin/env python3
"""Sends a fixed set of packets over the loopback interface and records,
for each, whether a packet socket with tcpdump's compiled filter for
'udp dst port 53' (udp53.cbpf, from `tcpdump -i lo -dd 'udp dst port 53'`)
received it. Writes packets.json: the frame bytes as the filter saw them and
the kernel's decision. Run as root:  sudo python3 capture.py

The first packets come from ordinary UDP, TCP and ICMP sockets. The rest are
Ethernet frames built here and sent with a packet socket on lo, because they
need an IPv4 option, a fragment offset, IPv6 (not built into the test
kernel) or ARP, which ordinary sockets do not produce.
"""
import json, os, re, socket, struct, subprocess, time

ETH_P_ALL = 0x0003
KEEP = []
SO_ATTACH_FILTER = 26

def load_cbpf(path):
    insns = [tuple(int(v, 0) for v in re.findall(r"0x[0-9a-fA-F]+|\d+", line))
             for line in open(path) if line.strip().startswith("{")]
    return insns

def sock(filt):
    s = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(ETH_P_ALL))
    s.bind(("lo", 0))
    if filt is not None:
        prog = b"".join(struct.pack("HBBI", *i) for i in filt)
        import ctypes
        buf = ctypes.create_string_buffer(prog)
        fprog = struct.pack("HL", len(filt), ctypes.addressof(buf))
        s.setsockopt(socket.SOL_SOCKET, SO_ATTACH_FILTER, fprog)
        KEEP.append(buf)
    s.settimeout(0.2)
    return s

def drain(s):
    out = []
    while True:
        try:
            data, addr = s.recvfrom(65535)
        except socket.timeout:
            return out
        out.append((data, addr[2]))  # addr[2] = pkttype

def csum(b):
    if len(b) % 2: b += b"\0"
    s = sum(struct.unpack(f"!{len(b)//2}H", b))
    while s >> 16: s = (s & 0xffff) + (s >> 16)
    return ~s & 0xffff

def ipv4(payload, proto, src="127.0.0.1", dst="127.0.0.1", opts=b"", frag=0, ident=0x1234):
    ihl = 5 + len(opts) // 4
    h = struct.pack("!BBHHHBBH4s4s", 0x40 | ihl, 0, 4 * ihl + len(payload), ident, frag, 64, proto, 0,
                    socket.inet_aton(src), socket.inet_aton(dst)) + opts
    h = h[:10] + struct.pack("!H", csum(h)) + h[12:]
    return h + payload

def udp(sport, dport, data):
    return struct.pack("!HHHH", sport, dport, 8 + len(data), 0) + data

def reply_label(d):
    """Names the packets the kernel sent in response to a test packet."""
    if d[23] == 1 and d[34] == 3:
        return "ICMP port unreachable sent in reply"
    if d[23] == 1 and d[34] == 0:
        return "ICMP echo reply"
    if d[23] == 6 and d[47] & 0x04:
        return "TCP reset sent in reply"
    return "reply"

def eth(ethertype, payload):
    return b"\0" * 12 + struct.pack("!H", ethertype) + payload

DNS_QUERY = bytes.fromhex("abcd01000001000000000000076578616d706c6503636f6d0000010001")  # A example.com

def main():
    filt = load_cbpf("udp53.cbpf")
    fs, raw = sock(filt), sock(None)
    tx = socket.socket(socket.AF_PACKET, socket.SOCK_RAW)
    tx.bind(("lo", 0))
    drain(fs), drain(raw)
    cases = []

    def case(label, send):
        drain(fs), drain(raw)
        send()
        time.sleep(0.1)
        seen = [d for d, t in drain(raw) if t != socket.PACKET_OUTGOING]
        acc = [d for d, t in drain(fs) if t != socket.PACKET_OUTGOING]
        for i, d in enumerate(seen):
            cases.append({"label": label if i == 0 else reply_label(d), "hex": d.hex(), "kernel_accept": d in acc})

    def udp_send(port, sport=0, data=DNS_QUERY):
        def f():
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            s.bind(("127.0.0.1", sport))
            s.sendto(data, ("127.0.0.1", port))
            s.close()
        return f

    def tcp_syn():
        s = socket.socket()
        try:
            s.connect(("127.0.0.1", 53))
        except OSError:
            pass
        s.close()

    case("DNS query over UDP to port 53", udp_send(53, 40000))
    case("UDP datagram to port 7000", udp_send(7000, 40001, b"x" * 16))
    case("UDP datagram from port 53 to port 5353", udp_send(5353, 53, DNS_QUERY))
    case("TCP connection attempt to port 53", tcp_syn)
    def ping():
        icmp = struct.pack("!BBHHH", 8, 0, 0, 0x4242, 1) + b"ping-payload"
        icmp = icmp[:2] + struct.pack("!H", csum(icmp)) + icmp[4:]
        s = socket.socket(socket.AF_INET, socket.SOCK_RAW, socket.IPPROTO_ICMP)
        s.sendto(icmp, ("127.0.0.1", 0))
        s.close()
    case("ICMP echo request", ping)
    rr = bytes([7, 7, 4]) + b"\0" * 4 + b"\0"  # record-route option, 4 bytes of room, padded to 8
    case("UDP to port 53 with an IPv4 option (IHL 7)",
         lambda: tx.send(eth(0x0800, ipv4(udp(40002, 53, DNS_QUERY), 17, opts=rr))))
    case("UDP to port 53, non-first IPv4 fragment",
         lambda: tx.send(eth(0x0800, ipv4(b"\0" * 24, 17, frag=0x0003))))
    v6 = struct.pack("!IHBB16s16s", 0x60000000, 8 + len(DNS_QUERY), 17, 64, b"\0" * 15 + b"\1", b"\0" * 15 + b"\1")
    case("DNS query over UDP to port 53 on IPv6", lambda: tx.send(eth(0x86DD, v6 + udp(40003, 53, DNS_QUERY))))
    arp = struct.pack("!HHBBH6s4s6s4s", 1, 0x0800, 6, 4, 1, b"\0" * 6, socket.inet_aton("127.0.0.1"), b"\0" * 6, socket.inet_aton("127.0.0.2"))
    case("ARP request", lambda: tx.send(eth(0x0806, arp)))
    json.dump({"kernel": os.uname().release, "filter": filt, "packets": cases}, open("packets.json", "w"), indent=1)
    for c in cases:
        print(c["kernel_accept"], c["label"], len(c["hex"]) // 2)

if __name__ == "__main__":
    main()
