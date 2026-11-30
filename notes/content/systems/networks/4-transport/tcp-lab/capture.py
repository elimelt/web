"""Kernel-timestamped capture of TCP segments on the loopback device.

Uses an AF_PACKET socket bound to lo (needs root) and SO_TIMESTAMPNS, so each
segment carries the time the kernel saw it. Loopback delivers every packet to
packet taps twice (once leaving, once arriving); only the arriving copy
(PACKET_HOST) is kept. Segments are filtered by TCP port.
"""
import socket
import struct
import threading
import time

ETH_P_ALL = 0x0003
SO_TIMESTAMPNS = 35
PACKET_HOST = 0
FLAGS = [(0x01, "F"), (0x02, "S"), (0x04, "R"), (0x08, "P"), (0x10, "A")]


class Capture:
    def __init__(self, ports):
        self.ports = set(ports)
        self.segs = []
        self.sock = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.ntohs(ETH_P_ALL))
        self.sock.setsockopt(socket.SOL_SOCKET, SO_TIMESTAMPNS, 1)
        self.sock.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 8 << 20)
        self.sock.bind(("lo", 0))
        self.sock.settimeout(0.05)
        self.stop_flag = False
        self.t = threading.Thread(target=self._run, daemon=True)

    def __enter__(self):
        self.t.start()
        return self

    def __exit__(self, *a):
        time.sleep(0.05)
        self.stop_flag = True
        self.t.join()
        self.sock.close()

    def _run(self):
        while not self.stop_flag:
            try:
                data, anc, _flags, addr = self.sock.recvmsg(256, 64)
            except socket.timeout:
                continue
            if addr[2] != PACKET_HOST:
                continue
            ts = None
            for lvl, typ, val in anc:
                if lvl == socket.SOL_SOCKET and typ == SO_TIMESTAMPNS:
                    sec, nsec = struct.unpack("qq", val[:16])
                    ts = sec + nsec * 1e-9
            # loopback frames carry a 14-byte Ethernet header
            eth_type = struct.unpack("!H", data[12:14])[0]
            if eth_type != 0x0800:
                continue
            ip = data[14:]
            ihl = (ip[0] & 0x0F) * 4
            if ip[9] != 6:
                continue
            tot_len = struct.unpack("!H", ip[2:4])[0]
            tcp = ip[ihl:]
            sport, dport, seq, ack = struct.unpack("!HHII", tcp[:12])
            if sport not in self.ports and dport not in self.ports:
                continue
            doff = (tcp[12] >> 4) * 4
            fl = tcp[13]
            payload = tot_len - ihl - doff
            self.segs.append({
                "t": ts, "sport": sport, "dport": dport, "seq": seq, "ack": ack,
                "flags": "".join(c for b, c in FLAGS if fl & b), "len": payload,
            })
