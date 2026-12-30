"""Send every probe the note's bench offers down the path in topo.py and
record what h1 gets back: UDP to an unused port or ICMP Echo, five TTLs, 73
sizes, Don't Fragment on and off, on two paths. On the first the narrow link
takes 1400 bytes. On the second it takes 1240, and router 2 sends no ICMP.

    unshare -nm --propagation private python3 record.py

Rate limits are off, so that every probe is answered on its own merits.
Writes raw/bench.json.gz (one line per probe, replies whole) and bench.json
(the answers as runs over the size, which the figure reads).
"""

import gzip
import json
import os
import select
import socket
import struct
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from probes import ETH_P_ALL, IP_MTU_DISCOVER, IP_RECVERR, checksum  # noqa: E402
from topo import H2, Topology, nspath, sysctl  # noqa: E402

KINDS = ["udp", "echo"]
TTLS = [1, 2, 3, 4, 64]
SIZES = list(range(60, 1501, 20))
PORT = 33434
NARROW = [1400, 1240]
DONT, PROBE = 0, 3  # DF off; DF on, ignoring any path MTU h1 has cached
QUIET = 0.25  # seconds without an answer before a probe counts as unanswered


def reply_to(cap, key):
    """The next IPv4 packet arriving at h1 that answers the probe `key`."""
    while select.select([cap], [], [], QUIET)[0]:
        frame, addr = cap.recvfrom(4096)
        if addr[2] == 4 or frame[12:14] != b"\x08\x00" or frame[23] != 1:
            continue
        icmp = frame[34:struct.unpack("!H", frame[16:18])[0] + 14]
        body = icmp if icmp[0] == 0 else icmp[8 + 20:]
        if body[4:8] == key[4:8] if key[0] == 8 else body[:4] == key[:4]:
            return frame[14:14 + struct.unpack("!H", frame[16:18])[0]]
    return None


def sweep(kind, df):
    """Runs in h1: one probe at a time, each with its own port or sequence."""
    cap = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(ETH_P_ALL))
    cap.bind(("h1r1", 0))
    raw = socket.socket(socket.AF_INET, socket.SOCK_RAW, socket.IPPROTO_ICMP)
    out, n = [], 0
    for ttl in TTLS:
        for size in SIZES:
            n += 1
            if kind == "udp":
                s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
                s.setsockopt(socket.IPPROTO_IP, IP_RECVERR, 1)
                s.bind(("0.0.0.0", 40000 + n))
                key = struct.pack("!HH", 40000 + n, PORT)
                data = bytes(size - 28)
            else:
                s = raw
                hdr = struct.pack("!BBHHH", 8, 0, 0, 77, n)
                body = bytes(size - 28)
                key = data = struct.pack("!BBHHH", 8, 0, checksum(hdr + body), 77, n) + body
            s.setsockopt(socket.IPPROTO_IP, IP_MTU_DISCOVER, PROBE if df else DONT)
            s.setsockopt(socket.IPPROTO_IP, socket.IP_TTL, ttl)
            s.sendto(data, (H2, PORT if kind == "udp" else 0))
            r = reply_to(cap, key)
            out.append([ttl, size, r.hex() if r else None])
            if s is not raw:
                s.close()
    print(json.dumps(out))


def fields(hexs):
    """What the figure shows of a reply."""
    if hexs is None:
        return None
    b = bytes.fromhex(hexs)
    icmp = b[20:]
    assert checksum(b[:20]) == 0 and checksum(icmp) == 0
    d = {"from": socket.inet_ntoa(b[12:16]), "type": icmp[0], "code": icmp[1], "len": len(b)}
    if icmp[0] == 3 and icmp[1] == 4:
        d["mtu"] = struct.unpack("!H", icmp[6:8])[0]
    if icmp[0] != 0:
        q = icmp[8:]
        d["quoted"] = len(q)
        d["qttl"] = q[8]
        d["qlen"], = struct.unpack("!H", q[2:4])
        d["qmf"] = bool(q[6] & 0x20)
    return d


def runs(rows):
    """Consecutive sizes with the same answer, lengths aside."""
    out = []
    for _, size, hexs in rows:
        f = fields(hexs)
        same = f and [f["from"], f["type"], f["code"], f.get("mtu", 0)]
        if out and out[-1][2] == same:
            out[-1][1] = size
        else:
            out.append([size, size, same])
    return out


def main():
    lines, table = [], {}
    for mute in (0, 1):
        for df in (0, 1):
            for kind in KINDS:
                t = Topology(NARROW[mute])
                try:
                    for n in ("r1", "r2", "r3", "h2"):
                        sysctl(n, "net.ipv4.icmp_ratelimit", 0)
                        sysctl(n, "net.ipv4.icmp_msgs_per_sec", 1000000)
                        sysctl(n, "net.ipv4.icmp_msgs_burst", 1000000)
                    if mute:
                        t.black_hole_icmp("r2")
                    r = subprocess.run(["nsenter", f"--net={nspath('h1')}", sys.executable, __file__, kind, str(df)],
                                       check=True, capture_output=True, text=True)
                finally:
                    t.close()
                rows = json.loads(r.stdout)
                for ttl, size, hexs in rows:
                    lines.append(json.dumps({"kind": kind, "ttl": ttl, "size": size, "df": df, "mute": mute, "reply": hexs}))
                for ttl in TTLS:
                    table[f"{kind} {ttl} {df} {mute}"] = runs([x for x in rows if x[0] == ttl])
                print(kind, "df", df, "mute", mute, sum(x[2] is None for x in rows), "unanswered of", len(rows), flush=True)
    os.makedirs(os.path.join(HERE, "raw"), exist_ok=True)
    with gzip.GzipFile(os.path.join(HERE, "raw/bench.json.gz"), "wb", mtime=0) as f:
        f.write("\n".join(lines).encode())
    with open(os.path.join(HERE, "bench.json"), "w") as f:
        json.dump({"ttls": TTLS, "sizes": [SIZES[0], SIZES[-1], 20], "answers": table}, f, indent=0)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        sweep(sys.argv[1], int(sys.argv[2]))
    else:
        main()
