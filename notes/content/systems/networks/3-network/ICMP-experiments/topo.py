"""Build a five-node IPv4 path out of network namespaces and veth pairs.

    h1 ---- r1 ---- r2 ==== r3 ---- h2
       1500    1500    1400    1500        (link MTU in bytes)

h1 and h2 are hosts, r1 to r3 are Linux routers (forwarding on, static
routes). The r2-r3 link has MTU 1400, so r2 is where path MTU discovery
happens. Run inside a private network and mount namespace:

    unshare -nm --propagation private python3 run_all.py

so the named namespaces (bind-mounted under /run/netns) are invisible to the
rest of the machine and disappear with the process. Topology.close() removes
them explicitly as well.
"""

import subprocess

from pyroute2 import IPRoute, NetNS, netns

PREFIX = "icmpx-"
NODES = ["h1", "r1", "r2", "r3", "h2"]
# (left node, right node, subnet index, MTU)
LINKS = [("h1", "r1", 1, 1500), ("r1", "r2", 12, 1500), ("r2", "r3", 23, 1400), ("r3", "h2", 3, 1500)]
HOSTNUM = {"h1": 1, "r1": 254, "r2": 2, "r3": 3, "h2": 1}

# addresses: link h1-r1 is 10.0.1.0/24 (h1 .1, r1 .254), r1-r2 10.0.12.0/24
# (r1 .1, r2 .2), r2-r3 10.0.23.0/24 (r2 .2, r3 .3), r3-h2 10.0.3.0/24
# (r3 .254, h2 .1). The test kernel boots with ipv6.disable=1, so IPv4 only.
ADDR = {
    ("h1", 1): 1, ("r1", 1): 254,
    ("r1", 12): 1, ("r2", 12): 2,
    ("r2", 23): 2, ("r3", 23): 3,
    ("r3", 3): 254, ("h2", 3): 1,
}


def v4(node, net):
    return f"10.0.{net}.{ADDR[(node, net)]}"



H1, H2 = v4("h1", 1), v4("h2", 3)


def nspath(node):
    return f"/run/netns/{PREFIX}{node}"


def sh(node, cmd, check=True, **kw):
    """Run a shell command inside a node's network namespace."""
    return subprocess.run(["nsenter", f"--net={nspath(node)}", "sh", "-c", cmd], check=check, **kw)


def sysctl(node, key, val):
    sh(node, f"echo {val} > /proc/sys/{key.replace('.', '/')}")


def read_sysctl(node, key):
    return sh(node, f"cat /proc/sys/{key.replace('.', '/')}", capture_output=True, text=True).stdout.strip()


class Topology:
    def __init__(self):
        self.ns = {}
        for n in NODES:
            name = PREFIX + n
            if name in netns.listnetns():
                netns.remove(name)
            netns.create(name)
            self.ns[n] = NetNS(name)
        for n in NODES:
            self.ns[n].link("set", index=self.ns[n].link_lookup(ifname="lo")[0], state="up")
            if n.startswith("r"):
                sysctl(n, "net.ipv4.ip_forward", 1)
        self.ifname = {}  # (node, subnet) -> ifname
        with IPRoute() as ip:
            for a, b, net, mtu in LINKS:
                ia, ib = f"{a}{b}", f"{b}{a}"  # e.g. h1r1 lives in h1, r1h1 in r1
                ip.link("add", ifname=ia, kind="veth", peer=ib)
                for ifn, node in ((ia, a), (ib, b)):
                    idx = ip.link_lookup(ifname=ifn)[0]
                    ip.link("set", index=idx, net_ns_fd=PREFIX + node)
                    self.ifname[(node, net)] = ifn
                for ifn, node in ((ia, a), (ib, b)):
                    nsx = self.ns[node]
                    idx = nsx.link_lookup(ifname=ifn)[0]
                    nsx.link("set", index=idx, mtu=mtu)
                    nsx.addr("add", index=idx, address=v4(node, net), prefixlen=24)
                    nsx.link("set", index=idx, state="up")
        # static routes: hosts default to their router; routers route toward
        # the far subnets through their neighbours
        self._route("h1", "0.0.0.0", 0, v4("r1", 1))
        self._route("h2", "0.0.0.0", 0, v4("r3", 3))
        for dst in (23, 3):
            self._route("r1", f"10.0.{dst}.0", 24, v4("r2", 12))
        self._route("r2", "10.0.1.0", 24, v4("r1", 12))
        self._route("r2", "10.0.3.0", 24, v4("r3", 23))
        for dst in (1, 12):
            self._route("r3", f"10.0.{dst}.0", 24, v4("r2", 23))

    def _route(self, node, dst, plen, gw):
        self.ns[node].route("add", dst=f"{dst}/{plen}", gateway=gw)

    def black_hole_icmp(self, node):
        """Discard every ICMP message the node itself originates (a router
        behind a filter that drops ICMP), while it keeps forwarding.
        Policy routing: locally generated packets (iif lo) with IP protocol 1
        look up table 100, which holds only a blackhole route."""
        nsx = self.ns[node]
        nsx.route("add", dst="0.0.0.0/0", type="blackhole", table=100)
        nsx.rule("add", table=100, priority=100, iifname="lo", ip_proto=1)

    def route_get(self, node, dst):
        r = self.ns[node].route("get", dst=dst)[0]
        metrics = r.get_attr("RTA_METRICS")
        mtu = metrics.get_attr("RTAX_MTU") if metrics else None
        cache = r.get_attr("RTA_CACHEINFO")
        expires = cache["rta_expires"] if cache else None
        return {"mtu": mtu, "expires": expires}

    def close(self):
        for n, nsx in self.ns.items():
            nsx.close()
            netns.remove(PREFIX + n)
        self.ns = {}


if __name__ == "__main__":
    t = Topology()
    try:
        print(sh("h1", "cat /proc/net/route", capture_output=True, text=True).stdout)
        print(t.route_get("h1", H2))
    finally:
        t.close()
    print("left:", netns.listnetns())
