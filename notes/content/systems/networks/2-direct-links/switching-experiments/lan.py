"""Build a switched LAN out of Linux bridges and veth pairs in the current
network namespace, and read its state from sysfs.

Run every experiment inside a fresh network and mount namespace, with sysfs
remounted so /sys/class/net shows that namespace's devices only:

    unshare -nm --propagation private sh -c \
        'mount -t sysfs sysfs /sys && python3 stp_runs.py ...'

Nothing here touches the host's own interfaces; the namespace and every
device in it disappear when the process exits.
"""

import os
import socket
import struct
import time

from pyroute2 import IPRoute

SYS = "/sys/class/net"
ETH_TYPE = 0x88B5  # IEEE 802 local experimental ethertype
STATE_NAMES = {0: "disabled", 1: "listening", 2: "learning", 3: "forwarding", 4: "blocking"}


def wr(path, val):
    with open(path, "w") as f:
        f.write(str(val))


def rd(path):
    with open(path) as f:
        return f.read().strip()


def check_namespace():
    """Refuse to run where the host's interfaces are visible."""
    names = set(os.listdir(SYS))
    if names - {"lo"}:
        raise SystemExit(f"not a fresh network namespace (sees {sorted(names)})")


def mac(i):
    return bytes([0x02, 0, 0, 0, 0, i])


def mac_str(b):
    return ":".join(f"{x:02x}" for x in b)


class Lan:
    """switches: {name: priority}; links: [(a, b, cost)]; hosts: {host: switch}."""

    def __init__(self, switches, links, hosts, stp=True, ageing=None):
        check_namespace()
        for k in ("all", "default"):  # no IPv6 neighbour discovery noise, if IPv6 exists
            if os.path.exists(f"/proc/sys/net/ipv6/conf/{k}"):
                wr(f"/proc/sys/net/ipv6/conf/{k}/disable_ipv6", 1)
        self.ip = IPRoute()
        self.switches = dict(switches)
        self.links = list(links)
        self.hosts = dict(hosts)
        self.ports = {s: [] for s in switches}  # switch -> [port ifname]
        self.link_ports = {}  # (a, b) -> (port on a, port on b)
        ip = self.ip
        for s, prio in switches.items():
            br = s.lower()
            ip.link("add", ifname=br, kind="bridge")
            wr(f"{SYS}/{br}/bridge/stp_state", 1 if stp else 0)
            wr(f"{SYS}/{br}/bridge/priority", prio)
            if ageing is not None:
                wr(f"{SYS}/{br}/bridge/ageing_time", ageing)
        for a, b, cost in links:
            pa, pb = f"{a}{b}".lower(), f"{b}{a}".lower()
            ip.link("add", ifname=pa, kind="veth", peer=pb)
            self._enslave(a, pa, cost)
            self._enslave(b, pb, cost)
            self.link_ports[(a, b)] = (pa, pb)
        for i, (h, s) in enumerate(sorted(hosts.items())):
            hif, pif = f"h{h}".lower(), f"{s}h{h}".lower()
            ip.link("add", ifname=hif, kind="veth", peer=pif)
            ip.link("set", index=self.idx(hif), address=mac_str(mac(0x0A + i)))
            self._enslave(s, pif, None)
        self.host_mac = {h: mac(0x0A + i) for i, h in enumerate(sorted(hosts))}
        self.socks = {}

    def idx(self, name):
        return self.ip.link_lookup(ifname=name)[0]

    def _enslave(self, s, port, cost):
        self.ip.link("set", index=self.idx(port), master=self.idx(s.lower()))
        self.ports[s].append(port)
        if cost is not None:
            wr(f"{SYS}/{s.lower()}/brif/{port}/path_cost", cost)

    def up(self):
        """Bring every device up; return the time just after the last one."""
        names = [s.lower() for s in self.switches]
        for ports in self.ports.values():
            names += ports
        names += [f"h{h}".lower() for h in self.hosts]
        for n in names:
            self.ip.link("set", index=self.idx(n), state="up")
        for h in self.hosts:
            sk = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(ETH_TYPE))
            sk.bind((f"h{h}".lower(), ETH_TYPE))
            sk.setblocking(False)
            self.socks[h] = sk
        return time.monotonic()

    def set_link(self, a, b, up):
        pa, _ = self.link_ports[(a, b)]
        self.ip.link("set", index=self.idx(pa), state="up" if up else "down")

    def port_states(self):
        out = {}
        for s, ports in self.ports.items():
            for p in ports:
                out[p] = int(rd(f"{SYS}/{s.lower()}/brif/{p}/state"))
        return out

    def bridge_attr(self, s, attr):
        return rd(f"{SYS}/{s.lower()}/bridge/{attr}")

    def fdb(self, s):
        """Learned (non-local) entries: {mac: (port_no, age in s)}."""
        with open(f"{SYS}/{s.lower()}/brforward", "rb") as f:
            raw = f.read()
        out = {}
        for off in range(0, len(raw) - len(raw) % 16, 16):
            m, port_no, is_local, age, port_hi = struct.unpack_from("6sBBIB", raw, off)
            if not is_local:
                out[mac_str(m)] = ((port_hi << 8) | port_no, age / 100.0)
        return out

    def port_no(self, s, port):
        return int(rd(f"{SYS}/{s.lower()}/brif/{port}/port_no"), 16)

    def send(self, src, dst, seq, broadcast=False):
        d = b"\xff" * 6 if broadcast else self.host_mac[dst]
        frame = d + self.host_mac[src] + struct.pack("!H", ETH_TYPE) + struct.pack("!I", seq) + bytes(42)
        self.socks[src].send(frame)

    def recv_all(self, h):
        """Drain host h's socket: list of (src mac, seq)."""
        got = []
        while True:
            try:
                data = self.socks[h].recv(2048)
            except BlockingIOError:
                return got
            got.append((mac_str(data[6:12]), struct.unpack("!I", data[14:18])[0]))

    def rx_packets(self, ifname):
        return int(rd(f"{SYS}/{ifname}/statistics/rx_packets"))

    def tx_packets(self, ifname):
        return int(rd(f"{SYS}/{ifname}/statistics/tx_packets"))
