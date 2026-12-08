"""Helpers shared by the socket experiments.

Every experiment runs inside a private network namespace (`unshare -n`), so it
has its own loopback interface, sysctls, counters and port space. This module
brings `lo` up without iproute2, reads socket states from /proc/net/tcp,
reads TCP_INFO, reads the TcpExt counters, and captures loopback packets with
an AF_PACKET socket.
"""

import fcntl
import socket
import struct
import time

SIOCGIFFLAGS, SIOCSIFFLAGS, IFF_UP = 0x8913, 0x8914, 0x1
SO_TIMESTAMPNS = 35
ETH_P_ALL = 0x0003
PACKET_OUTGOING = 4

# include/net/tcp_states.h
STATES = {1: "ESTABLISHED", 2: "SYN_SENT", 3: "SYN_RECV", 4: "FIN_WAIT1",
          5: "FIN_WAIT2", 6: "TIME_WAIT", 7: "CLOSE", 8: "CLOSE_WAIT",
          9: "LAST_ACK", 10: "LISTEN", 11: "CLOSING", 12: "NEW_SYN_RECV"}


def lo_up():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    ifr = struct.pack("16sH14s", b"lo", 0, b"")
    flags = struct.unpack("16sH14s", fcntl.ioctl(s, SIOCGIFFLAGS, ifr))[1]
    fcntl.ioctl(s, SIOCSIFFLAGS, struct.pack("16sH14s", b"lo", flags | IFF_UP, b""))
    s.close()


def sysctl(name, value=None):
    path = "/proc/sys/" + name.replace(".", "/")
    if value is not None:
        with open(path, "w") as f:
            f.write(str(value))
    with open(path) as f:
        return f.read().strip()


def proc_tcp():
    """Rows of /proc/net/tcp: (local_port, remote_port, state, tx_queue, rx_queue).

    For a LISTEN socket rx_queue is the accept-queue length (sk_ack_backlog).
    """
    rows = []
    with open("/proc/net/tcp") as f:
        next(f)
        for line in f:
            p = line.split()
            lport = int(p[1].split(":")[1], 16)
            rport = int(p[2].split(":")[1], 16)
            tx, rx = (int(x, 16) for x in p[4].split(":"))
            rows.append((lport, rport, STATES.get(int(p[3], 16), p[3]), tx, rx))
    return rows


def tcp_info(sock):
    """state, retransmits, unacked, sacked, total_retrans from struct tcp_info.

    For a listening socket Linux reports the accept-queue length in unacked
    and the accept-queue limit (sk_max_ack_backlog) in sacked.
    """
    raw = sock.getsockopt(socket.IPPROTO_TCP, socket.TCP_INFO, 104)
    v = struct.unpack("8B24I", raw[:104])
    return {"state": STATES.get(v[0], v[0]), "retransmits": v[2],
            "unacked": v[8 + 4], "sacked": v[8 + 5], "total_retrans": v[8 + 23]}


def tcpext():
    with open("/proc/net/netstat") as f:
        lines = f.read().splitlines()
    for i in range(0, len(lines), 2):
        if lines[i].startswith("TcpExt:"):
            k, v = lines[i].split()[1:], lines[i + 1].split()[1:]
            return dict(zip(k, map(int, v)))
    return {}


FLAGS = [(0x01, "F"), (0x02, "S"), (0x04, "R"), (0x08, "P"), (0x10, ".")]


class Capture:
    """AF_PACKET capture on lo, kernel timestamps (CLOCK_REALTIME, ns)."""

    def __init__(self):
        self.s = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(ETH_P_ALL))
        self.s.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 8 << 20)
        self.s.setsockopt(socket.SOL_SOCKET, SO_TIMESTAMPNS, 1)
        self.s.bind(("lo", 0))
        self.s.setblocking(False)

    def drain(self):
        """TCP segments seen so far, one per segment (the outgoing copy)."""
        out = []
        while True:
            try:
                data, anc, _, addr = self.s.recvmsg(65536, 64)
            except BlockingIOError:
                break
            if addr[2] != PACKET_OUTGOING:  # lo delivers each frame twice
                continue
            ts = None
            for lvl, typ, d in anc:
                if lvl == socket.SOL_SOCKET and typ == SO_TIMESTAMPNS:
                    sec, nsec = struct.unpack("qq", d[:16])
                    ts = sec * 10**9 + nsec
            ip = data[14:]
            if len(ip) < 20 or ip[0] >> 4 != 4 or ip[9] != 6:
                continue
            ihl = (ip[0] & 15) * 4
            tot = struct.unpack("!H", ip[2:4])[0]
            tcp = ip[ihl:]
            sport, dport, seq, ack = struct.unpack("!HHII", tcp[:12])
            doff = (tcp[12] >> 4) * 4
            fl = tcp[13]
            out.append({"t": ts, "sport": sport, "dport": dport, "seq": seq, "ack": ack,
                        "flags": "".join(c for b, c in FLAGS if fl & b),
                        "len": tot - ihl - doff})
        return out

    def close(self):
        self.s.close()


def sleep_until(t_ns):
    d = (t_ns - time.time_ns()) / 1e9
    if d > 0:
        time.sleep(d)
