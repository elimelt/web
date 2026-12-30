"""Records the frames of the note on a small Linux network, and what Linux does
with a frame whose number names the wrong reader, or nobody.

    client --- switch --- router --- server
    192.0.2.10        192.0.2.1 | 198.51.100.1   198.51.100.53

Needs root, iproute2 and tcpdump. Makes four network namespaces and removes
them. Writes frames.json beside itself:  sudo python3 record.py
To send the frames already in frames.json again:  sudo python3 record.py again
"""
import json, os, pathlib, platform, socket, struct, subprocess, sys, time

NS = ["ncpC", "ncpS", "ncpR", "ncpD"]
OUT = pathlib.Path(__file__).with_name("frames.json")
CLIENT, SERVER = "192.0.2.10", "198.51.100.53"
HTTP = b"GET / HTTP/1.1\r\nHost: example.com\r\n\r\n"


def sh(cmd):
    return subprocess.run(cmd, shell=True, check=True, capture_output=True, text=True).stdout


def inside(ns, mode, *args):
    """This file again, inside a namespace."""
    return subprocess.Popen(["ip", "netns", "exec", ns, sys.executable, __file__, mode, *args],
                            stdout=subprocess.PIPE, text=True)


def build():
    for n in NS:
        sh(f"ip netns add {n}; ip -n {n} link set lo up")
        if os.path.exists("/proc/sys/net/ipv6"):
            sh(f"ip netns exec {n} sysctl -qw net.ipv6.conf.default.disable_ipv6=1")
    for a, an, am, b, bn, bm in [("ncpC", "eth0", "3a:9f:12:c4:08:5e", "ncpS", "p1", "4e:11:d3:60:f2:01"),
                                 ("ncpR", "left", "5e:20:b7:41:aa:01", "ncpS", "p2", "4e:11:d3:60:f2:02"),
                                 ("ncpR", "right", "5e:20:b7:41:aa:02", "ncpD", "eth0", "8e:d4:63:0b:77:35")]:
        sh(f"ip -n {a} link add {an} address {am} type veth peer name {bn} netns {b} address {bm}")
        for n, i in ((a, an), (b, bn)):
            sh(f"ip -n {n} link set {i} up; ip netns exec {n} ethtool -K {i} tx off rx off gso off gro off tso off")
    sh("ip -n ncpS link add br0 type bridge; ip -n ncpS link set br0 up; ip -n ncpS link set p1 master br0; ip -n ncpS link set p2 master br0")
    sh(f"ip -n ncpC addr add {CLIENT}/24 dev eth0; ip -n ncpD addr add {SERVER}/24 dev eth0")
    sh("ip -n ncpR addr add 192.0.2.1/24 dev left; ip -n ncpR addr add 198.51.100.1/24 dev right")
    sh("ip -n ncpC route add default via 192.0.2.1; ip -n ncpD route add default via 198.51.100.1")
    sh("ip netns exec ncpR sysctl -qw net.ipv4.ip_forward=1")
    # A second network, 10.0.0.0/24, whose frames travel inside UDP datagrams.
    for n, me, you, inner, mac in (("ncpC", CLIENT, SERVER, "10.0.0.1", "a6:52:0d:e8:91:01"), ("ncpD", SERVER, CLIENT, "10.0.0.2", "b2:7c:f4:19:3d:02")):
        sh(f"ip -n {n} link add vx0 address {mac} type vxlan id 7 dstport 4789 local {me} remote {you}")
        sh(f"ip -n {n} addr add {inner}/24 dev vx0; ip -n {n} link set vx0 up; ip netns exec {n} ethtool -K vx0 tx off rx off gso off gro off")


def remove():
    for n in NS:
        subprocess.run(["ip", "netns", "del", n], capture_output=True)


# ---- What runs inside the namespaces

def question(name="example.com", ident=0x1A2B):
    labels = b"".join(bytes([len(p)]) + p.encode() for p in name.split("."))
    return struct.pack(">6H", ident, 0x0100, 1, 0, 0, 0) + labels + b"\0" + struct.pack(">2H", 1, 1)


def csum(b):
    s = sum(struct.unpack(f">{(len(b) + 1) // 2}H", b + b"\0" * (len(b) % 2)))
    while s >> 16:
        s = (s & 0xFFFF) + (s >> 16)
    return ~s & 0xFFFF


def serve():
    """Takes questions on UDP port 53 and one web request at a time on TCP port 80."""
    import threading
    udp = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); udp.bind(("", 53))
    tcp = socket.socket(); tcp.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1); tcp.bind(("", 80)); tcp.listen()
    def web():
        while True:
            c, _ = tcp.accept(); c.recv(4096); c.sendall(b"HTTP/1.1 204 No Content\r\n\r\n"); c.close()
    threading.Thread(target=web, daemon=True).start()
    print("ready", flush=True)
    while True:
        udp.recvfrom(4096)


def send(what):
    if what in ("dns", "tunnel"):
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.sendto(question(), (SERVER if what == "dns" else "10.0.0.2", 53))
    elif what == "web":
        s = socket.create_connection((SERVER, 80)); s.sendall(HTTP); s.recv(4096); s.close()
    elif what == "ping":
        s = socket.socket(socket.AF_INET, socket.SOCK_RAW, socket.IPPROTO_ICMP)
        m = struct.pack(">BBHHH", 8, 0, 0, 0x51C7, 1) + bytes(range(16, 32))
        s.sendto(m[:2] + struct.pack(">H", csum(m)) + m[4:], (SERVER, 0)); s.settimeout(1); s.recv(4096)


def sniff(dev, seconds):
    """Prints every frame of one interface as a line: direction, hex."""
    s = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(3)); s.bind((dev, 0))
    print("ready", flush=True)
    end = time.time() + float(seconds)
    while (left := end - time.time()) > 0:
        s.settimeout(left)
        try:
            b, a = s.recvfrom(65535)
        except TimeoutError:
            break
        print("out" if a[2] == 4 else "in", b.hex(), flush=True)


def inject(dev, frame):
    s = socket.socket(socket.AF_PACKET, socket.SOCK_RAW); s.bind((dev, 0)); s.send(bytes.fromhex(frame))


def counters():
    """Every error counter of the server's kernel."""
    out = {}
    for f in ("/proc/net/snmp", "/proc/net/netstat"):
        lines = sh(f"ip netns exec ncpD cat {f}").splitlines()
        for h, v in zip(lines[::2], lines[1::2]):
            p = h.split(":")[0]
            out |= {p + k: int(x) for k, x in zip(h.split()[1:], v.split()[1:])}
    vx = json.loads(sh("ip -n ncpD -s -s -j link show vx0"))[0]["stats64"]["rx"]
    out |= {"Vxlan" + k: v for k, v in vx.items()}
    keep = ("InHdrErrors", "InCsumErrors", "InErrs", "InErrors", "InUnknownProtos", "NoPorts", "InTruncatedPkts", "OutRsts", "OutDestUnreachs", "InDelivers", "InDatagrams", "UdpInDatagrams", "InSegs", "InMsgs")
    return {k: v for k, v in out.items() if k.endswith(keep) or k.startswith("Vxlan")}


# ---- The experiment

def watch(where, act, seconds=1.0):
    """Runs act() while every interface in `where` is read; returns the frames of each."""
    p = {w: inside(w[0], "sniff", w[1], str(seconds)) for w in where}
    for x in p.values():
        assert x.stdout.readline() == "ready\n"
    act()
    return {w: [l.split() for l in x.communicate()[0].splitlines()] for w, x in p.items()}


def rekey(frame, at, value):
    """The same frame with another number at `at`, and the IP checksum made right again."""
    f = bytearray(frame)
    f[at:at + len(value)] = value
    if f[12:14] == b"\x08\x00":
        f[24:26] = b"\0\0"; f[24:26] = struct.pack(">H", csum(bytes(f[14:34])))
    return bytes(f)


def record(R, S, go):
    """The five frames as the server got them, and the first as it left the client."""
    kinds = {"dns": lambda b: b[23] == 17 and b[36:38] == b"\0\x35", "web": lambda b: b[23] == 6 and HTTP[:3] in b, "ping": lambda b: b[23] == 1, "tunnel": lambda b: b[23] == 17 and b[36:38] == struct.pack(">H", 4789) and b[62:64] == b"\x08\0"}
    frames, first = {}, None
    for what, is_it in kinds.items():
        got = watch([S, R], lambda: go(what))
        pick = lambda w, way: next(bytes.fromhex(h) for d, h in got[w] if d == way and h[24:28] == "0800" and is_it(bytes.fromhex(h)))
        frames[what] = pick(R, "in")
        if what == "dns":
            first = pick(S, "out")
    sh("ip -n ncpR neigh flush all; ip -n ncpD neigh flush all")
    got = watch([R], lambda: go("dns"))
    frames["arp"] = next(bytes.fromhex(h) for d, h in got[R] if d == "in" and h[24:28] == "0806")
    return frames, first


def is_answer(h):
    """Anything the server sends but its own question for the router's card address."""
    return not (h[24:28] == "0806" and h[40:44] == "0001")


def main(again=False):
    remove()
    server = None
    try:
        build()
        server = inside("ncpD", "serve"); server.stdout.readline()
        R, S = ("ncpD", "eth0"), ("ncpC", "eth0")
        go = lambda what: inside("ncpC", "send", what).wait()
        go("dns"); go("web"); go("tunnel")
        if again:
            old = json.loads(OUT.read_text())
            frames = {k: bytes.fromhex(v) for k, v in old["frames"].items()}
        else:
            frames, first = record(R, S, go)

        # Hand each frame to another reader, or to nobody, by changing one number.
        ip4 = {"dns": 23, "web": 23, "ping": 23, "tunnel": 23}
        trials = []
        for what, f in frames.items():
            for name, et in (("ARP", 0x0806), ("IPv4", 0x0800)):
                if f[12:14] != struct.pack(">H", et):
                    trials.append((what, name, rekey(f, 12, struct.pack(">H", et))))
            if what in ip4:
                for name, p in (("ICMP", 1), ("TCP", 6), ("UDP", 17)):
                    if f[23] != p:
                        trials.append((what, name, rekey(f, 23, bytes([p]))))
        def port(f, n):
            f = bytearray(f); old = struct.unpack(">H", f[36:38])[0]
            at = 40 if f[23] == 17 else 50
            c = ~struct.unpack(">H", f[at:at + 2])[0] & 0xFFFF
            c = c - old + n; c = (c & 0xFFFF) + (c >> 16)
            f[36:38] = struct.pack(">H", n); f[at:at + 2] = struct.pack(">H", ~c & 0xFFFF)
            return bytes(f)
        trials += [("dns", "EtherType 88b5", rekey(frames["dns"], 12, b"\x88\xb5")), ("dns", "protocol 253", rekey(frames["dns"], 23, b"\xfd")),
                   ("dns", "UDP port 54", port(frames["dns"], 54)), ("web", "TCP port 81", port(frames["web"], 81)), ("dns", "VXLAN", port(frames["dns"], 4789)), ("dns", "itself", frames["dns"])]
        handed = []
        for what, to, f in trials:
            time.sleep(0.05)
            before = counters()
            got = watch([R], lambda: inside("ncpR", "inject", "right", f.hex()).wait(), 0.5)
            after = counters()
            sent = [h for d, h in got[R] if d == "out" and is_answer(h)]
            handed.append({"frame": what, "to": to, "counted": {k: after[k] - before[k] for k in after if after[k] != before[k] and not k.startswith("Ip" + "Ext")}, "answers": sent})
        OUT.write_text(json.dumps(old | {"handed": handed} if again else {
            "recorded": time.strftime("%Y-%m-%d"), "kernel": platform.release(), "iproute2": sh("ip -V").split("iproute2-")[1].split(",")[0].strip(),
            "frames": {k: v.hex() for k, v in frames.items()}, "dns_first_cable": first.hex(), "handed": handed}, indent=1) + "\n")
        print(OUT.read_text())
    finally:
        if server:
            server.kill()
        remove()


if sys.argv[1:] == ["again"]:
    main(again=True)
elif len(sys.argv) > 1:
    globals()[sys.argv[1]](*sys.argv[2:])
else:
    main()
