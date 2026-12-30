"""One small LAN in network namespaces: a switch (a Linux bridge) and four hosts.

laptop 10.0.0.2, printer 10.0.0.9, router 10.0.0.1, and a stranger at 10.0.0.66.
Each card's address ends in the same number as its IP address. The router also
answers for 198.51.100.7, which is off the LAN. Several LANs can run at once:
their namespaces are called arp<n>-<host>. Needs root."""
import os
import re
import socket
import subprocess
import threading
import time

from arp import EVERYONE, REPLY, REQUEST, frame

HOSTS = {"laptop": 2, "printer": 9, "router": 1, "stranger": 66}
FAR = "198.51.100.7"


def ip_of(h):
    return f"10.0.0.{HOSTS[h]}"


def mac_of(h):
    return f"02:00:00:00:00:{HOSTS[h]:02d}"


def sh(cmd, check=True):
    r = subprocess.run(cmd, shell=True, capture_output=True, text=True)
    if check and r.returncode:
        raise RuntimeError(f"{cmd}\n{r.stderr}")
    return r.stdout


class Lan:
    def __init__(self, n=0, ages=True, far=False):
        self.n = n
        self.close()
        sw = f"arp{n}-sw"
        sh(f"ip netns add {sw}; ip -n {sw} link add br0 type bridge; ip -n {sw} link set br0 up")
        for h, k in HOSTS.items():
            ns = self.ns(h)
            sh(f"ip netns add {ns} && ip -n {ns} link set lo up && "
               f"ip -n {sw} link add p{k} type veth peer name eth0 netns {ns} && "
               f"ip -n {ns} link set eth0 address {mac_of(h)} && "
               f"ip -n {ns} addr add {ip_of(h)}/24 dev eth0 && "
               f"ip -n {sw} link set p{k} master br0 && ip -n {sw} link set p{k} up && ip -n {ns} link set eth0 up")
            if h != "router":
                sh(f"ip -n {ns} route add default via {ip_of('router')}")
            if not ages:
                # Entries keep their state for an hour, so only frames change them.
                self.run(h, "sysctl -qw net.ipv4.neigh.eth0.base_reachable_time_ms=7200000 "
                            "net.ipv4.neigh.eth0.delay_first_probe_time=3600 net.ipv4.neigh.eth0.gc_stale_time=3600")
        if far:
            # A real host behind the router, so that the router only forwards.
            r, f = self.ns("router"), self.ns("far")
            sh(f"ip netns add {f}; ip -n {r} link add far0 type veth peer name eth0 netns {f}; "
               f"ip -n {r} addr add 198.51.100.1/24 dev far0; ip -n {r} link set far0 up; "
               f"ip -n {f} addr add {FAR}/24 dev eth0; ip -n {f} link set eth0 up; ip -n {f} link set lo up; "
               f"ip -n {f} route add default via 198.51.100.1")
        else:
            self.run("router", f"ip addr add {FAR}/32 dev lo")
        self.run("router", "sysctl -qw net.ipv4.ip_forward=1")

    def ns(self, h):
        return f"arp{self.n}-{h}"

    def run(self, h, cmd, check=True):
        return sh(f"ip netns exec {self.ns(h)} {cmd}", check)

    def popen(self, h, argv, **kw):
        return subprocess.Popen(["ip", "netns", "exec", self.ns(h), *argv], text=True, **kw)

    def relay(self):
        """The stranger passes packets on, knows the real addresses and keeps them."""
        self.run("stranger", "sysctl -qw net.ipv4.ip_forward=1 net.ipv4.conf.all.send_redirects=0 net.ipv4.conf.eth0.send_redirects=0")
        for h in HOSTS:
            if h != "stranger":
                self.run("stranger", f"ip neigh replace {ip_of(h)} lladdr {mac_of(h)} dev eth0 nud permanent")

    def socket(self, ns, dev, proto=0x0806, family=socket.AF_PACKET):
        """A raw socket on a card inside a namespace, made on a thread that enters it."""
        box = []

        def make():
            with open(f"/run/netns/{ns}") as f:
                os.setns(f.fileno(), os.CLONE_NEWNET)
            s = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(proto))
            s.bind((dev, proto))
            box.append(s)

        t = threading.Thread(target=make)
        t.start()
        t.join()
        return box[0]

    def say(self, sock, op, claim, to, tip=None, sha="stranger"):
        """One ARP frame on `sock`. `claim` is the sender IP (a host name or an IP),
        placed at `sha`'s card. A reply goes unicast to `to` (a host) or broadcast;
        a request is always broadcast. `tip` is the target IP (name or IP)."""
        raw = lambda h: bytes.fromhex(mac_of(h).replace(":", ""))
        spa = ip_of(claim) if claim in HOSTS else claim
        target = (ip_of(tip) if tip in HOSTS else tip) if tip else spa
        dst = raw(to) if (op == REPLY and to) else EVERYONE
        tha = raw(to) if (op == REPLY and to) else bytes(6)
        sock.send(frame(dst, op, raw(sha), spa, tha, target))

    def table(self, h):
        """{last number of the IP address: (last number of the MAC address or None, state)}"""
        out = {}
        for line in self.run(h, "ip neigh show dev eth0").splitlines():
            m = re.match(r"10\.0\.0\.(\d+)(?: lladdr \S+:(\d\d))? .*?([A-Z]+)\s*$", line)
            if m:
                out[int(m[1])] = (int(m[2]) if m[2] else None, m[3])
        return out

    def close(self):
        for h in [*HOSTS, "far", "sw"]:
            sh(f"ip netns del arp{self.n}-{h}", check=False)
