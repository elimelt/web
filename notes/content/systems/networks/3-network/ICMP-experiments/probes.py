"""Probes run inside h1's network namespace (standard library only).

    nsenter --net=/run/netns/icmpx-h1 python3 probes.py <command> [options]

Each command prints one JSON object. Commands that capture write the frames
seen on h1's interface to a pcap file (Ethernet link type), as tcpdump would.

  traceroute-udp   classic UDP traceroute: 3 probes per TTL, 60-byte packets,
                   destination port 33434 + probe number, IP_RECVERR to read the
                   ICMP error the kernel queues on the probe's socket (the
                   mechanism Linux traceroute's default method uses)
  traceroute-icmp  the same with ICMP Echo Requests on a raw socket (-I)
  ping             Echo Requests at a fixed interval
  pmtud            a DF datagram larger than the path MTU, then a retry at the
                   size the Frag Needed message reported
  burst            many TTL-limited probes as fast as possible or paced, counting
                   the Time Exceeded replies (rate limiting)
  two-sources      a burst from one address, then one probe from another
"""

import argparse
import errno
import json
import os
import select
import socket
import struct
import time

IP_RECVERR = 11
IP_MTU_DISCOVER = 10
IP_MTU = 14
IP_PMTUDISC_DONT, IP_PMTUDISC_DO = 0, 2
SO_EE_ORIGIN_ICMP = 2
ETH_P_ALL, ETH_P_IP = 0x0003, 0x0800
SO_TIMESTAMPNS = 35
PACKET_OUTGOING = 4
BASE_PORT = 33434


def now():
    return time.clock_gettime(time.CLOCK_REALTIME)


class Capture:
    """An AF_PACKET socket on one interface, read after the probes are done."""

    def __init__(self, ifname, snap=2048):
        self.s = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(ETH_P_ALL))
        self.s.setsockopt(socket.SOL_SOCKET, 33, 16 << 20)  # SO_RCVBUFFORCE
        self.s.setsockopt(socket.SOL_SOCKET, SO_TIMESTAMPNS, 1)
        self.s.bind((ifname, 0))
        self.s.setblocking(False)
        self.snap = snap
        self.frames = []

    def drain(self):
        while True:
            try:
                data, anc, _, addr = self.s.recvmsg(65536, 64)
            except BlockingIOError:
                break
            ts = None
            for lvl, typ, val in anc:
                if lvl == socket.SOL_SOCKET and typ == SO_TIMESTAMPNS:
                    sec, nsec = struct.unpack("qq", val[:16])
                    ts = sec + nsec / 1e9
            if len(data) >= 14 and struct.unpack("!H", data[12:14])[0] == ETH_P_IP:
                self.frames.append((ts, addr[2] == PACKET_OUTGOING, len(data), data[: self.snap]))
        return self.frames

    def write_pcap(self, path):
        self.drain()
        with open(path, "wb") as f:
            f.write(struct.pack("<IHHiIII", 0xA1B23C4D, 2, 4, 0, 0, self.snap, 1))  # nanosecond pcap
            for ts, _, orig, data in self.frames:
                sec = int(ts)
                f.write(struct.pack("<IIII", sec, int(round((ts - sec) * 1e9)), len(data), orig))
                f.write(data)

    def ip_packets(self):
        """[(t, outgoing, hex of the IP packet without the Ethernet header)]"""
        self.drain()
        return [(ts, out, data[14:].hex()) for ts, out, _, data in self.frames]


def read_err(sock, timeout):
    """Wait for one entry on the socket's error queue; return its fields."""
    r = select.poll()
    r.register(sock, select.POLLERR)
    if not r.poll(timeout * 1000):
        return None
    t = now()
    _, anc, _, _ = sock.recvmsg(2048, 512, socket.MSG_ERRQUEUE)
    for lvl, typ, val in anc:
        if lvl == socket.IPPROTO_IP and typ == IP_RECVERR:
            ee_errno, origin, typ_, code, _, info, data = struct.unpack("=IBBBBII", val[:16])
            off = socket.inet_ntoa(val[20:24]) if len(val) >= 24 else None
            return {"t": t, "errno": errno.errorcode.get(ee_errno, ee_errno), "origin": origin,
                    "type": typ_, "code": code, "info": info, "offender": off}
    return None


def traceroute_udp(dst, max_ttl=30, nq=3, wait=1.0, plen=60):
    hops, port = [], BASE_PORT
    payload = b"\x40" * (plen - 28)
    done = False
    for ttl in range(1, max_ttl + 1):
        probes = []
        for _ in range(nq):
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.setsockopt(socket.IPPROTO_IP, socket.IP_TTL, ttl)
            s.setsockopt(socket.IPPROTO_IP, IP_RECVERR, 1)
            s.connect((dst, port))
            t0 = now()
            s.send(payload)
            e = read_err(s, wait)
            s.close()
            if e is None:
                probes.append({"ttl": ttl, "port": port, "addr": None})
            else:
                probes.append({"ttl": ttl, "port": port, "addr": e["offender"], "type": e["type"],
                               "code": e["code"], "rtt_ms": (e["t"] - t0) * 1e3})
                done = done or (e["type"] == 3 and e["offender"] == dst)
            port += 1
        hops.append(probes)
        if done:
            break
    return hops


def checksum(b):
    if len(b) % 2:
        b += b"\0"
    s = sum(struct.unpack(f"!{len(b) // 2}H", b))
    while s >> 16:
        s = (s & 0xFFFF) + (s >> 16)
    return ~s & 0xFFFF


def echo_packet(ident, seq, size=56):
    data = struct.pack("!d", now()) + bytes(range(size - 8))
    hdr = struct.pack("!BBHHH", 8, 0, 0, ident, seq)
    return struct.pack("!BBHHH", 8, 0, checksum(hdr + data), ident, seq) + data


def recv_icmp(raw, ident, seq, deadline):
    """Read the raw ICMP socket until a reply that belongs to (ident, seq)."""
    while True:
        left = deadline - now()
        if left <= 0:
            return None
        if not select.select([raw], [], [], left)[0]:
            return None
        pkt, (src, _) = raw.recvfrom(2048)
        t = now()
        ihl = (pkt[0] & 15) * 4
        typ, code = pkt[ihl], pkt[ihl + 1]
        if typ == 0:
            i, q = struct.unpack("!HH", pkt[ihl + 4: ihl + 8])
        elif typ in (3, 11):
            inner = pkt[ihl + 8:]
            iihl = (inner[0] & 15) * 4
            if inner[9] != 1:
                continue
            i, q = struct.unpack("!HH", inner[iihl + 4: iihl + 8])
        else:
            continue
        if (i, q) == (ident, seq):
            return {"t": t, "addr": src, "type": typ, "code": code}


def traceroute_icmp(dst, max_ttl=30, nq=3, wait=1.0):
    raw = socket.socket(socket.AF_INET, socket.SOCK_RAW, socket.IPPROTO_ICMP)
    ident = os.getpid() & 0xFFFF
    hops, seq, done = [], 1, False
    for ttl in range(1, max_ttl + 1):
        raw.setsockopt(socket.IPPROTO_IP, socket.IP_TTL, ttl)
        probes = []
        for _ in range(nq):
            t0 = now()
            raw.sendto(echo_packet(ident, seq, 32), (dst, 0))
            r = recv_icmp(raw, ident, seq, t0 + wait)
            if r is None:
                probes.append({"ttl": ttl, "seq": seq, "addr": None})
            else:
                probes.append({"ttl": ttl, "seq": seq, "addr": r["addr"], "type": r["type"],
                               "code": r["code"], "rtt_ms": (r["t"] - t0) * 1e3})
                done = done or r["type"] == 0
            seq += 1
        hops.append(probes)
        if done:
            break
    return hops


def ping(dst, count, interval, wait=1.0, size=56):
    raw = socket.socket(socket.AF_INET, socket.SOCK_RAW, socket.IPPROTO_ICMP)
    ident = (os.getpid() + 1) & 0xFFFF
    rtts, lost = [], 0
    for seq in range(1, count + 1):
        t0 = now()
        raw.sendto(echo_packet(ident, seq, size), (dst, 0))
        r = recv_icmp(raw, ident, seq, t0 + wait)
        if r and r["type"] == 0:
            rtts.append((r["t"] - t0) * 1e3)
        else:
            lost += 1
        sl = t0 + interval - now()
        if sl > 0:
            time.sleep(sl)
    return {"sent": count, "lost": lost, "rtt_ms": rtts}


def pmtud(dst, port=9, size=1500):
    """Send a DF datagram of `size` bytes (IP total length), read the error,
    then retry at the path MTU the kernel learned."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    s.setsockopt(socket.IPPROTO_IP, IP_RECVERR, 1)
    s.setsockopt(socket.IPPROTO_IP, IP_MTU_DISCOVER, IP_PMTUDISC_DO)
    s.connect((dst, port))
    steps = []
    for attempt in range(4):
        before = s.getsockopt(socket.IPPROTO_IP, IP_MTU)
        try:
            s.send(b"\x55" * (size - 28))
        except OSError as e:  # the kernel already knows the datagram is too big
            steps.append({"size": size, "mtu_before": before, "local_error": errno.errorcode[e.errno]})
            size = s.getsockopt(socket.IPPROTO_IP, IP_MTU)
            continue
        e = read_err(s, 2.0)
        after = s.getsockopt(socket.IPPROTO_IP, IP_MTU)
        steps.append({"size": size, "mtu_before": before, "error": e, "mtu_after": after})
        if e is None or e["type"] != 3 or e["code"] != 4:
            break
        size = e["info"]
    # the local check: another send at the old size now fails at once
    try:
        s.send(b"\x55" * (1500 - 28))
        local = None
    except OSError as e:
        local = errno.errorcode[e.errno]
    return {"steps": steps, "resend_1500": local}


def burst(dst, n, rate, ttl=1, wait=2.0):
    """n UDP probes with the given TTL, back to back (rate 0) or paced at rate/s.
    Replies are counted on the error queue of one socket; distinct ports."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    s.setsockopt(socket.IPPROTO_IP, socket.IP_TTL, ttl)
    s.setsockopt(socket.IPPROTO_IP, IP_RECVERR, 1)
    s.setsockopt(socket.SOL_SOCKET, 33, 16 << 20)
    t0 = now()
    for i in range(n):
        if rate:
            target = t0 + i / rate
            while now() < target:
                pass
        for _ in range(3):  # a queued ICMP error is reported once by the next call
            try:
                s.sendto(b"\x40" * 32, (dst, BASE_PORT + i % 1000))
                break
            except OSError:
                continue
    end = now()
    got = []
    while True:
        e = read_err(s, wait)
        if e is None:
            break
        got.append(e["t"] - t0)
    return {"n": n, "rate": rate, "send_s": end - t0, "replies": len(got), "reply_t": got}


def two_sources(dst, first, second, n):
    """n probes that die at router 1, back to back from one address, then one
    from another: does the first burst use up what the second would get?"""
    socks = []
    for src in (first, second):
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.bind((src, 0))
        s.setsockopt(socket.IPPROTO_IP, socket.IP_TTL, 1)
        socks.append(s)
    socks[1].setsockopt(socket.IPPROTO_IP, IP_RECVERR, 1)
    t0 = now()
    for i in range(n):
        socks[0].sendto(bytes(32), (dst, BASE_PORT + i))
    socks[1].sendto(bytes(32), (dst, BASE_PORT + n))
    t1 = now()
    return {"n": n, "send_s": t1 - t0, "second_answered": read_err(socks[1], 1.0) is not None}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd")
    ap.add_argument("--dst", required=True)
    ap.add_argument("--iface")
    ap.add_argument("--pcap")
    ap.add_argument("--count", type=int, default=10)
    ap.add_argument("--interval", type=float, default=0.2)
    ap.add_argument("--n", type=int, default=100)
    ap.add_argument("--rate", type=float, default=0)
    ap.add_argument("--ttl", type=int, default=1)
    ap.add_argument("--size", type=int, default=56)
    ap.add_argument("--src", nargs=2)
    ap.add_argument("--wait", type=float, default=1.0)
    a = ap.parse_args()
    cap = Capture(a.iface) if a.iface else None
    if a.cmd == "traceroute-udp":
        out = {"hops": traceroute_udp(a.dst, wait=a.wait)}
    elif a.cmd == "traceroute-icmp":
        out = {"hops": traceroute_icmp(a.dst, wait=a.wait)}
    elif a.cmd == "ping":
        out = ping(a.dst, a.count, a.interval, size=a.size)
    elif a.cmd == "pmtud":
        out = pmtud(a.dst)
    elif a.cmd == "burst":
        out = burst(a.dst, a.n, a.rate, a.ttl)
    elif a.cmd == "two-sources":
        out = two_sources(a.dst, *a.src, a.n)
    else:
        raise SystemExit(f"unknown command {a.cmd}")
    if cap:
        time.sleep(0.05)
        out["packets"] = cap.ip_packets()
        if a.pcap:
            cap.write_pcap(a.pcap)
    print(json.dumps(out))


if __name__ == "__main__":
    main()
