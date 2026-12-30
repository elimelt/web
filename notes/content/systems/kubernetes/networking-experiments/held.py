#!/usr/bin/env python3
"""held.py iptables|nftables: one TCP connection to a Service, held while the Service changes under it.

    unshare -n python3 -I held.py nftables > held-nftables.txt

Runs as root inside a fresh network namespace that plays the node, so no rule or address touches the
host. The client and each of the five pods get a namespace of their own, joined by a bridge "cni0".
The Service rules are the ones kube-proxy v1.38.0 wrote for dist/dist (raw/demo-*.txt), loaded
unchanged. kube-proxy itself isn't running: the script makes the edits to them that it would make.
It needs nft, iptables, busybox (for "ip"), unshare and nsenter.
"""
import collections, fcntl, os, re, socket, struct, subprocess as sp, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
MODE = sys.argv[1]
VIP, PORT = "10.96.144.234", 80
PODS = [f"10.250.2.{i}" for i in range(1, 6)]
CLIENT = "10.244.0.7"
SVC, CHAIN = "KUBE-SVC-PE54WLAEZGFKHY3Y", "service-SV3BECUM-dist/dist/tcp/"
SEP = {}  # pod address -> its KUBE-SEP chain
SERVER = """
import socket, sys, threading
s = socket.create_server((sys.argv[1], 8080), backlog=512)
def serve(c):
    while c.recv(64): c.sendall(sys.argv[1].encode())
    c.close()
while True: threading.Thread(target=serve, args=(s.accept()[0],), daemon=True).start()
"""


def run(cmd, stdin=None):
    r = sp.run(cmd, shell=True, input=stdin, capture_output=True, text=True)
    if r.returncode:
        sys.exit(f"{cmd}\n{r.stderr}")
    return r.stdout


def pod(name, addr, prefix, gateway):
    """A namespace with eth0, joined to the bridge; returns the process that keeps it alive."""
    keeper = sp.Popen(["unshare", "-n", "sleep", "300"])
    while os.readlink(f"/proc/{keeper.pid}/ns/net") == os.readlink("/proc/self/ns/net"):
        time.sleep(0.01)
    had = {n for _, n in socket.if_nameindex()}
    run(f"busybox ip link add {name} type veth")
    peer = next(n for _, n in socket.if_nameindex() if n not in had | {name})  # busybox lets the kernel name it
    run(f"busybox ip link set {peer} netns {keeper.pid}")
    run(f"busybox brctl addif cni0 {name}; busybox ip link set {name} up")
    run(f"nsenter -t {keeper.pid} -n sh -c 'busybox ip link set {peer} name eth0; busybox ip link set lo up;"
        f" busybox ip addr add {addr}/{prefix} dev eth0; busybox ip link set eth0 up; busybox ip route add default via {gateway}'")
    return keeper


def inside(keeper, make):
    """Calls make() with this process in the keeper's namespace; a socket stays where it was made."""
    home = os.open("/proc/self/ns/net", os.O_RDONLY)
    there = os.open(f"/proc/{keeper.pid}/ns/net", os.O_RDONLY)
    os.setns(there)
    try:
        return make()
    finally:
        os.setns(home); os.close(home); os.close(there)


def rules(pods):
    """What kube-proxy leaves in the kernel for dist/dist when its ready endpoints are these."""
    if MODE == "nftables":
        ends = ", ".join(f"{i} : {p} . 8080" for i, p in enumerate(pods))
        run("nft -f -", f"flush chain ip kube-proxy {CHAIN}\nadd rule ip kube-proxy {CHAIN} meta l4proto tcp "
            f"dnat ip to numgen random mod {len(pods)} map {{ {ends} }}\n")
    else:
        lines = [f"-A {SVC} -m statistic --mode random --probability {1 / (len(pods) - i):.11f} -j {SEP[p]}"
                 for i, p in enumerate(pods[:-1])] + [f"-A {SVC} -j {SEP[pods[-1]]}"]
        run("iptables-restore --noflush", "\n".join(["*nat", f":{SVC} - [0:0]", *lines, "COMMIT", ""]))


def delete_service():
    if MODE == "nftables":
        run("nft -f -", f"delete element ip kube-proxy service-ips {{ {VIP} . tcp . {PORT} }}\n"
            f"delete element ip kube-proxy cluster-ips {{ {VIP} }}\ndelete chain ip kube-proxy {CHAIN}\n")
    else:
        rule = next(l for l in run("iptables-save -t nat").splitlines() if l.startswith(f"-A KUBE-SERVICES -d {VIP}/32"))
        run("iptables -t nat " + rule.replace("-A", "-D", 1)); run(f"iptables -t nat -F {SVC}; iptables -t nat -X {SVC}")


def connect(timeout=2.0):
    def make():
        s = socket.socket(); s.settimeout(timeout); s.connect((VIP, PORT)); return s
    return inside(client, make)


def ask(s):
    s.sendall(b"who are you?")
    return s.recv(64).decode()


def sniff(keeper):
    return inside(keeper, lambda: socket.socket(socket.AF_PACKET, socket.SOCK_DGRAM, socket.htons(3)))


def seen(sock):
    """The first TCP packet waiting on this packet socket, as 'source > destination'."""
    sock.settimeout(1)
    while True:
        b, (_, kind, *_) = sock.recvfrom(2048); n = (b[0] & 15) * 4
        if kind == 0x0800 and b[9] == 6:
            a, d = socket.inet_ntoa(b[12:16]), socket.inet_ntoa(b[16:20]); p, q = struct.unpack("!HH", b[n:n + 4])
            return f"{a}:{p} > {d}:{q}"


def tally(n=1000):
    c = collections.Counter()
    for _ in range(n):
        s = connect(); c[ask(s)] += 1; s.close()
    return "  ".join(f"{p} {c[p]}" for p in PODS)


def tcp(s):
    info = s.getsockopt(socket.IPPROTO_TCP, socket.TCP_INFO, 104)
    return {1: "ESTABLISHED", 7: "CLOSED", 8: "CLOSE_WAIT"}.get(info[0], info[0]), info[2]


open("/proc/sys/net/ipv4/ip_forward", "w").write("1")
run("busybox ip link set lo up; busybox ip link add cni0 type bridge; busybox ip link set cni0 up;"
    " busybox ip addr add 10.244.0.1/24 dev cni0; busybox ip addr add 10.250.0.1/16 dev cni0")
client = pod("client", CLIENT, 24, "10.244.0.1")
keepers = {p: pod(f"pod{i}", p, 32, "10.250.0.1 dev eth0 onlink") for i, p in enumerate(PODS, 1)}
servers = {p: sp.Popen(["nsenter", "-t", str(k.pid), "-n", sys.executable, "-I", "-c", SERVER, p]) for p, k in keepers.items()}
if MODE == "nftables":
    run(f"nft -f {HERE}/raw/demo-nft.txt")
else:
    run(f"iptables-restore < {HERE}/raw/demo-iptables-nat.txt")
    for l in run("iptables-save -t nat").splitlines():
        if m := re.match(r"-A (KUBE-SEP-\S+) .*dist/dist.*--to-destination ([\d.]+):", l):
            SEP[m[2]] = m[1]
time.sleep(1)
try:
    print(f"mode {MODE}, Service {VIP}:{PORT}, five endpoints\n\n== is the address on any interface of the node?")
    addrs = re.findall(r"inet ([\d.]+)", run("busybox ip addr"))
    print("  addresses:", " ".join(addrs), "->", "yes" if VIP in addrs else "no")
    at_client, at_pod = sniff(client), {p: sniff(k) for p, k in keepers.items()}
    held = connect(); me = ask(held)
    print("\n== one connection, held from here on")
    print("  client's getpeername():  %s:%d" % held.getpeername())
    print("  answered by:            ", me)
    print("  leaving the client:     ", seen(at_client))
    print("  arriving at the pod:    ", seen(at_pod[me]))
    for l in open("/proc/net/nf_conntrack"):
        if f"sport={held.getsockname()[1]} " in l:
            print("  conntrack:", " ".join(l.split()))
    left = [p for p in PODS if p != me]
    rules(left)
    print(f"\n== {me} taken out of the Service")
    print("  1,000 new connections:  ", tally())
    print("  1,000 more requests on the held one:", dict(collections.Counter(ask(held) for _ in range(1000))))
    delete_service()
    print("\n== the Service deleted")
    try:
        connect(); print("  a new connection: made")
    except OSError:
        print("  a new connection: fails")
    print("  1,000 more requests on the held one:", dict(collections.Counter(ask(held) for _ in range(1000))))
    run(f"pkill -9 -P {servers[me].pid} || kill -9 {servers[me].pid}"); servers[me].wait()
    print(f"\n== the process in {me} killed")
    try:
        print("  next read on the held one:", repr(held.recv(64)), "(end of stream)")
    except OSError as e:
        print("  next read on the held one:", type(e).__name__)
    # The same start again, but this time the pod's network disappears without a word.
    if MODE == "nftables":
        run(f"nft delete table ip kube-proxy; nft -f {HERE}/raw/demo-nft.txt")
    else:
        run(f"iptables-restore < {HERE}/raw/demo-iptables-nat.txt")
    rules(left)
    held = connect(); me = ask(held)
    run(f"busybox ip link del pod{PODS.index(me) + 1}")
    print(f"\n== a second held connection, to {me}; now that pod's interface is gone")
    held.settimeout(1); t = time.time()
    held.sendall(b"who are you?")
    for until in (1, 5, 20):
        try:
            while time.time() - t < until:
                try: held.recv(64); break
                except TimeoutError: pass
            err = "no error"
        except OSError as e: err = str(e)
        state, tries = tcp(held)
        print(f"  after {until:2} s: {state}, {tries} retransmissions, {err}")
finally:
    for p in [*servers.values(), *keepers.values(), client]:
        p.kill()
