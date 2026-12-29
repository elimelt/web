"""The note's LAN, built from Linux bridges and veth pairs with iproute2.

Three bridges s1, s2, s3 in a line, and a spare cable between s1 and s3. Every
bridge has four ports: 1 and 2 are sockets for hosts, 3 and 4 hold cables.

    s1: 3 to s2, 4 to s3      s2: 3 to s1, 4 to s3      s3: 3 to s2, 4 to s1

A host is the far end of a socket's veth pair, up and carrying the host's
address. An empty socket has its far end down, so the bridge port has no carrier.

Always run inside a fresh network and mount namespace (see run.sh): nothing
here is visible to, or can touch, the machine's own interfaces.
"""

import json
import os
import socket
import struct
import subprocess
import time

SYS = "/sys/class/net"
ETH_TYPE = 0x88B5  # IEEE 802 local experimental ethertype
STATES = ["disabled", "listening", "learning", "forwarding", "blocking"]
SWITCHES = {"s1": 4096, "s2": 8192, "s3": 12288}  # priority, so s1 has the lowest ID
CABLES = {  # name: (one port, the other port)
    "s1-s2": (("s1", 3), ("s2", 3)),
    "s2-s3": (("s2", 4), ("s3", 3)),
    "s1-s3": (("s1", 4), ("s3", 4)),
}
HOMES = {"A": ("s1", 1), "B": ("s2", 1), "C": ("s3", 1)}
COST = 1  # so a distance is a number of cables
MAC = {h: bytes([2, 0, 0, 0, 0, 10 + i]) for i, h in enumerate("ABC")}
NAME = {m.hex(":"): h for h, m in MAC.items()}


def port(sw, n):
    return f"{sw}p{n}"


def host_end(sw, n):
    return f"{sw}h{n}"


def ip(*lines):
    subprocess.run(["ip", "-batch", "-"], input="\n".join(lines) + "\n", text=True, check=True)


def write(path, value):
    with open(path, "w") as f:
        f.write(str(value))


def read(path):
    with open(path) as f:
        return f.read().strip()


class Lan:
    def __init__(self, stp, spare):
        """stp: run the kernel's spanning tree. spare: the s1-s3 cable starts plugged in."""
        if set(os.listdir(SYS)) - {"lo", "bonding_masters"}:
            raise SystemExit("not a fresh network namespace")
        for k in ("all", "default"):
            if os.path.exists(f"/proc/sys/net/ipv6/conf/{k}"):
                write(f"/proc/sys/net/ipv6/conf/{k}/disable_ipv6", 1)
        cmds = [f"link add {s} type bridge stp_state {int(stp)} priority {p} mcast_snooping 0" for s, p in SWITCHES.items()]
        peer = {}
        for (a, i), (b, j) in CABLES.values():
            cmds.append(f"link add {port(a, i)} type veth peer name {port(b, j)}")
        for s in SWITCHES:
            for n in (1, 2):
                cmds.append(f"link add {port(s, n)} type veth peer name {host_end(s, n)}")
        # joined in order, so the kernel gives them the numbers 1 to 4
        cmds += [f"link set {port(s, n)} master {s}" for s in SWITCHES for n in (1, 2, 3, 4)]
        ip(*cmds)
        for s in SWITCHES:
            for n in (1, 2, 3, 4):
                assert int(read(f"{SYS}/{port(s, n)}/brport/port_no"), 16) == n
                write(f"{SYS}/{port(s, n)}/brport/path_cost", COST)
        self.at, self.sock = {}, {}
        up = [port(s, n) for s in SWITCHES for n in (1, 2, 3, 4) if (s, n) != ("s1", 4)]
        ip(*[f"link set {d} up" for d in list(SWITCHES) + up])
        self.spare = False
        for h, home in HOMES.items():
            self.plug(h, home)
        if spare:
            self.cable("s1-s3", True)
        self.t0 = time.monotonic()

    def plug(self, h, home):
        dev = host_end(*home)
        ip(f"link set {dev} address {MAC[h].hex(':')}", f"link set {dev} up")
        s = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(ETH_TYPE))
        s.bind((dev, ETH_TYPE))
        s.setblocking(False)
        self.at[h], self.sock[h] = home, s

    def move(self, h, home):
        ip(f"link set {host_end(*self.at[h])} down")
        self.sock[h].close()
        self.plug(h, home)

    def cable(self, name, up):
        (a, i), _ = CABLES[name]
        ip(f"link set {port(a, i)} {'up' if up else 'down'}")

    def send(self, src, dst, signed=None, seq=0):
        """dst: a host or '*'. signed: another host whose address goes in as the source."""
        to = b"\xff" * 6 if dst == "*" else MAC[dst]
        self.sock[src].send(to + MAC[signed or src] + struct.pack("!HI", ETH_TYPE, seq) + bytes(42))

    def received(self, h):
        """Sources and numbers of the frames h has been given since the last call."""
        got = []
        while True:
            try:
                data = self.sock[h].recv(2048)
            except BlockingIOError:
                return got
            except OSError as e:  # the socket reports once that its interface went down
                if e.errno != 100:
                    raise
                continue
            got.append((NAME.get(data[6:12].hex(":")), struct.unpack("!I", data[14:18])[0]))

    def tables(self):
        """What each bridge has learned: {bridge: {host: port number}}."""
        out = {}
        for s in SWITCHES:
            rows = json.loads(subprocess.run(["bridge", "-j", "fdb", "show", "br", s, "dynamic"], capture_output=True, text=True, check=True).stdout or "[]")
            out[s] = {NAME[r["mac"]]: int(r["ifname"][-1]) for r in rows if r.get("mac") in NAME}
        return out

    def forget(self):
        for s in SWITCHES:
            subprocess.run(["bridge", "fdb", "flush", "dev", s, "dynamic"], check=True)

    def states(self):
        return {port(s, n): STATES[int(read(f"{SYS}/{port(s, n)}/brport/state"))] for s in SWITCHES for n in (3, 4)}

    def close(self):
        for s in self.sock.values():
            s.close()
        ip(*[f"link del {s}" for s in SWITCHES], *[f"link del {port(*a)}" for a, _ in CABLES.values()], *[f"link del {port(s, n)}" for s in SWITCHES for n in (1, 2)])
