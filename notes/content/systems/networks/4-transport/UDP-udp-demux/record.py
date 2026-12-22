"""Records which Linux UDP socket receives each datagram, for the UdpDemux figure.

Builds random socket tables on the loopback interface (bind with or without
SO_REUSEADDR or SO_REUSEPORT, then optionally connect), sends datagrams from a
few fixed peers and records the socket that received each one, or none. The
process is pinned to one CPU, because compute_score in net/ipv4/udp.c adds a
point to a socket whose last datagram arrived on the current CPU.

Run as root or any user on Linux:  python3 record.py > fixtures.json
Addresses map onto the figure's: 127.0.0.1 and 127.0.0.2 are the host's two
addresses, 127.0.0.21/22/23 are peers, and ports 47530/47531 stand for 53/5353.
"""

import errno
import json
import os
import platform
import random
import select
import socket

HOSTS = ["0.0.0.0", "127.0.0.1", "127.0.0.2"]
PORTS = [47530, 47531]
PEERS = [("127.0.0.21", 41001), ("127.0.0.22", 41002), ("127.0.0.21", 41002)]
SENDERS = PEERS + [("127.0.0.23", 41005)]
OPTS = ["none", "reuseaddr", "reuseport"]


def trial(rng):
    n = rng.randint(1, 6)
    rows = []
    for _ in range(n):
        rows.append({
            "addr": rng.choice(HOSTS),
            "port": rng.choice(PORTS),
            "opt": rng.choice(OPTS),
            "peer": rng.choice([None, None, 0, 1, 2]),
        })
    socks = []
    for r in rows:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.setblocking(False)
        if r["opt"] == "reuseaddr":
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        if r["opt"] == "reuseport":
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEPORT, 1)
        try:
            s.bind((r["addr"], r["port"]))
            r["bind"] = "ok"
        except OSError as e:
            r["bind"] = errno.errorcode[e.errno]
            s.close()
            socks.append(None)
            continue
        if r["peer"] is not None:
            s.connect(PEERS[r["peer"]])
        r["local"] = s.getsockname()[0]
        socks.append(s)
    senders = []
    for a in SENDERS:
        t = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        t.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        t.bind(a)
        senders.append(t)
    grams = []
    live = [s for s in socks if s is not None]
    for k in range(14):
        src = rng.randrange(len(SENDERS))
        dst = rng.choice(HOSTS[1:])
        port = rng.choice(PORTS)
        payload = f"{k}".encode()
        senders[src].sendto(payload, (dst, port))
        got = None
        ready, _, _ = select.select(live, [], [], 0.05) if live else ([], [], [])
        for s in ready:
            data = s.recv(100)
            assert data == payload, (data, payload)
            assert got is None
            got = socks.index(s)
        grams.append({"src": src, "dst": dst, "port": port, "to": got})
    for s in live + senders:
        s.close()
    return {"rows": rows, "grams": grams}


def main():
    os.sched_setaffinity(0, {0})
    rng = random.Random(461)
    out = {
        "kernel": platform.release(),
        "hosts": HOSTS, "ports": PORTS, "peers": PEERS, "senders": SENDERS,
        "trials": [trial(rng) for _ in range(400)],
    }
    print(json.dumps(out, separators=(",", ":")))


if __name__ == "__main__":
    main()
