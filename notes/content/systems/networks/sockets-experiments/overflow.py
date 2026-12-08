"""Accept-queue overflow: eight clients connect to a listener that does not
call accept for 2.5 s.

    unshare -n python3 overflow.py BACKLOG RUN_ID > raw/overflow-bBACKLOG-rRUN_ID.json

Times are ms after a common start T0. The server calls listen(BACKLOG) at 0,
sleeps, and from 2500 calls accept() eight times, logging when each returns
and the peer's port. Client i (0..7) binds port 18630+i (so its port names
it), calls a blocking connect() at 20 + 20 i, and logs when connect returns
and how many SYN retransmissions TCP_INFO counted. A sampler reads
/proc/net/tcp every 5 ms; an AF_PACKET socket captures every segment on lo.
The TcpExt counters ListenOverflows and ListenDrops are read before and after.
"""

import json
import os
import socket
import sys
import threading
import time

from lifecycle import MS, child, read_all, sampler
from nsutil import Capture, lo_up, sleep_until, tcp_info, tcpext

PORT = 18621
K = 8
ACCEPT_AT = 2500
CLOSE_AT = 3900
END = 4000


def server(T0, w, backlog):
    log = {"accepts": []}
    sleep_until(T0)
    l = socket.socket()
    l.bind(("127.0.0.1", PORT))
    t = time.time_ns()
    l.listen(backlog)
    log["listen"] = {"t": t, "limit": tcp_info(l)["sacked"]}
    sleep_until(T0 + ACCEPT_AT * MS)
    conns = []
    for _ in range(K):
        t0 = time.time_ns()
        c, peer = l.accept()
        t1 = time.time_ns()
        log["accepts"].append({"t_enter": t0, "t_return": t1, "peer": peer[1]})
        conns.append(c)
    sleep_until(T0 + CLOSE_AT * MS)
    for c in conns:
        c.close()
    l.close()
    os.write(w, json.dumps(log).encode())
    os.close(w)


def clients(T0, w):
    out = [None] * K

    def one(i):
        s = socket.socket()
        s.bind(("127.0.0.1", 18630 + i))
        sleep_until(T0 + (20 + 20 * i) * MS)
        t0 = time.time_ns()
        s.connect(("127.0.0.1", PORT))
        t1 = time.time_ns()
        out[i] = {"i": i, "port": 18630 + i, "t_enter": t0, "t_return": t1,
                  "syn_retrans": tcp_info(s)["total_retrans"]}
        sleep_until(T0 + CLOSE_AT * MS)
        s.close()

    th = [threading.Thread(target=one, args=(i,)) for i in range(K)]
    for t in th:
        t.start()
    for t in th:
        t.join()
    os.write(w, json.dumps(out).encode())
    os.close(w)


def main():
    backlog, run = int(sys.argv[1]), int(sys.argv[2])
    lo_up()
    before = tcpext()
    cap = Capture()
    T0 = time.time_ns() + 100 * MS
    kids = [child(lambda T, w: server(T, w, backlog), T0), child(clients, T0),
            child(lambda T, w: sampler(T, w, END, 0.005), T0)]
    res = [read_all(r) for _, r in kids]
    for pid, _ in kids:
        os.waitpid(pid, 0)
    sleep_until(T0 + END * MS)
    pkts = cap.drain()
    after = tcpext()
    rel = lambda t: round((t - T0) / 1000, 1)
    srv, cli, smp = res
    srv["listen"]["t"] = rel(srv["listen"]["t"])
    for a in srv["accepts"]:
        a["t_enter"], a["t_return"] = rel(a["t_enter"]), rel(a["t_return"])
    for c in cli:
        c["t_enter"], c["t_return"] = rel(c["t_enter"]), rel(c["t_return"])
    for s in smp["changes"]:
        s["t0"], s["t1"] = rel(s["t0"]), rel(s["t1"])
    for p in pkts:
        p["t"] = rel(p["t"])
    ctr = {k: after.get(k, 0) - before.get(k, 0)
           for k in ("ListenOverflows", "ListenDrops", "TCPReqQFullDrop", "SyncookiesSent")}
    print(json.dumps({"backlog": backlog, "run": run, "kernel": os.uname().release,
                      "python": sys.version.split()[0], "port": PORT,
                      "unit": "microseconds after T0", "server": srv, "clients": cli,
                      "samples": smp, "packets": pkts, "counters": ctr}, separators=(",", ":")))


if __name__ == "__main__":
    main()
