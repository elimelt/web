"""Restart a Linux router under a running TCP connection. Needs root.

    python3 reboot.py plain     (then nat, firewall and shared: each adds to reboot.json)

    client, other -- [LAN bridge] -- router -- [WAN bridge] -- server

Each box is a network namespace. The bridges sit in one of their own, so the
hosts' links stay up while the router is gone. Restarting the router deletes
its namespace and with it everything it remembers, waits OFF seconds, and
builds it again with the same addresses, MAC addresses and rules.

Case        Router          Who sends first after the restart
plain       forwards        client, or server; or the client while it is off
nat         masquerades     client, or server
firewall    masquerades and drops what comes from outside for no connection
                            it knows: the server, and 6 s later the client
shared      masquerades     two clients that use the same source port: the one
                            that connected first, or the other
"""
import errno
import json
import os
import socket
import subprocess
import sys
import threading
import time
from pathlib import Path

OFF = 5
RUNS = 5
PORT = 7000
NS = {n: f"nsvc-{n}" for n in ("client", "other", "router", "server", "wire")}


def sh(line, ns=None):
    cmd = (["ip", "netns", "exec", NS[ns]] if ns else []) + line.split()
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL)


def plug(box, dev, addr, mac, bridge, via=None):
    far = f"w{box[:2]}{dev}"
    sh(f"ip link add {dev} netns {NS[box]} address {mac} type veth peer name {far} netns {NS['wire']}")
    sh(f"ip link set {far} master {bridge} up", "wire")
    sh("ip link set lo up", box)
    sh(f"ip addr add {addr}/24 dev {dev}", box)
    sh(f"ip link set {dev} up", box)
    if via:
        sh(f"ip route add default via {via}", box)


def router(nat):
    sh(f"ip netns add {NS['router']}")
    plug("router", "lan", "192.168.1.1", "02:00:00:00:00:01", "lan")
    plug("router", "wan", "203.0.113.1", "02:00:00:00:00:02", "wan")
    if nat:
        sh("iptables -t nat -A POSTROUTING -o wan -j MASQUERADE", "router")
    if nat == "firewall":
        for chain in ("INPUT", "FORWARD"):
            sh(f"iptables -A {chain} -i wan -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT", "router")
            sh(f"iptables -A {chain} -i wan -j DROP", "router")
    sh("sysctl -qw net.ipv4.ip_forward=1", "router")


def clear():
    for name in NS.values():
        subprocess.run(["ip", "netns", "del", name], stderr=subprocess.DEVNULL)


def build(nat):
    clear()
    for box in ("client", "other", "server", "wire"):
        sh(f"ip netns add {NS[box]}")
    for b in ("lan", "wan"):
        sh(f"ip link add {b} type bridge", "wire")
        sh(f"ip link set {b} up", "wire")
    plug("client", "eth", "192.168.1.10", "02:00:00:00:00:10", "lan", "192.168.1.1")
    plug("other", "eth", "192.168.1.11", "02:00:00:00:00:11", "lan", "192.168.1.1")
    # Without translation the server needs the way back to 192.168.1.0/24.
    plug("server", "eth", "203.0.113.9", "02:00:00:00:00:09", "wan", "203.0.113.1")
    router(nat)


def inside(box, make):
    """Runs make() in the box's namespace. A socket stays where it was made."""
    out = []

    def go():
        import ctypes
        with open(f"/run/netns/{NS[box]}") as f:
            if ctypes.CDLL(None, use_errno=True).setns(f.fileno(), 0x40000000):
                raise OSError(ctypes.get_errno(), "setns")
        out.append(make())

    t = threading.Thread(target=go)
    t.start()
    t.join()
    return out[0]


def connect(box, port):
    s = socket.socket()
    s.bind(("", port))
    s.settimeout(5)
    s.connect(("203.0.113.9", PORT))
    s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    return s


def send_and_wait(src, dst, text, limit=20, want=None):
    """Seconds until dst has text, or what either end was told instead."""
    t0 = time.monotonic()
    try:
        src.sendall(text)
    except OSError as e:
        return {"error": errno.errorcode[e.errno], "at": "sender"}
    dst.settimeout(0.05)
    while time.monotonic() - t0 < limit:
        try:
            got = dst.recv(100)
            return {"seconds": round(time.monotonic() - t0, 3)} if got == (want or text) else {"error": f"read {got!r}", "at": "receiver"}
        except TimeoutError:
            pass
        except OSError as e:
            return {"error": errno.errorcode[e.errno], "at": "receiver"}
        e = src.getsockopt(socket.SOL_SOCKET, socket.SO_ERROR)
        if e:
            return {"error": errno.errorcode[e], "at": "sender"}
    return {"error": "nothing within limit"}


def restart(nat, meanwhile=lambda: None):
    sh(f"ip netns del {NS['router']}")
    time.sleep(1)
    meanwhile()
    time.sleep(OFF - 1)
    router(nat)


def one(nat, first):
    build(nat)
    ls = inside("server", lambda: socket.create_server(("", PORT)))
    c = inside("client", lambda: connect("client", 5000))
    s, peer = ls.accept()
    before = [send_and_wait(c, s, b"hello"), send_and_wait(s, c, b"hi")]
    if first == "meanwhile":
        restart(nat, lambda: c.sendall(b"anyone?"))
        after = send_and_wait(c, s, b"", want=b"anyone?")
    else:
        restart(nat)
        after = send_and_wait(*((c, s) if first == "client" else (s, c)), b"still there?")
    reply = send_and_wait(s, c, b"yes") if "seconds" in after and first != "server" else None
    for x in (c, s, ls):
        x.close()
    return {"peer": peer[0], "before": before, "after": after, "reply": reply}


def firewall():
    build("firewall")
    ls = inside("server", lambda: socket.create_server(("", PORT)))
    c = inside("client", lambda: connect("client", 5000))
    s, _ = ls.accept()
    out = {"before": [send_and_wait(c, s, b"hello"), send_and_wait(s, c, b"hi")]}
    restart("firewall")
    out["server speaks"] = send_and_wait(s, c, b"still there?", limit=6)
    out["then client"] = send_and_wait(c, s, b"I am")
    # What the server said in vain is still under way.
    out["server heard after all"] = send_and_wait(c, c, b"", want=b"still there?")
    for x in (c, s, ls):
        x.close()
    return out


def shared(first):
    build(True)
    ls = inside("server", lambda: socket.create_server(("", PORT)))
    c1 = inside("client", lambda: connect("client", 5000))
    s1, p1 = ls.accept()
    c2 = inside("other", lambda: connect("other", 5000))
    s2, p2 = ls.accept()
    pairs = {"older": (c1, s1), "newer": (c2, s2)}
    restart(True)
    out = {"ports_at_server": [p1[1], p2[1]]}
    for who in (("older", "newer") if first == "older" else ("newer", "older")):
        out[who] = send_and_wait(*pairs[who], who.encode(), limit=10)
    for x in (c1, c2, s1, s2, ls):
        x.close()
    return out


CASES = {
    "plain": [(f"plain, {f}", lambda f=f: one(False, f)) for f in ("client", "server", "meanwhile")],
    "nat": [(f"nat, {f}", lambda f=f: one(True, f)) for f in ("client", "server")],
    "firewall": [("firewall, server", firewall)],
    "shared": [(f"shared, {f}", lambda f=f: shared(f)) for f in ("older", "newer")],
}


def main():
    path = Path(__file__).with_name("reboot.json")
    out = json.loads(path.read_text()) if path.exists() else {"router_off_s": OFF, "runs": {}}
    out["kernel"] = os.uname().release
    try:
        for name, run in CASES[sys.argv[1]]:
            out["runs"][name] = [run() for _ in range(RUNS)]
            print(name, *out["runs"][name], sep="\n  ")
    finally:
        clear()
    path.write_text(json.dumps(out, indent=1) + "\n")


if __name__ == "__main__":
    main()
