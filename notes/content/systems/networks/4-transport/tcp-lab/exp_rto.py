"""Retransmission timeouts on Linux loopback, from kernel-timestamped captures.

1. SYN backoff: an iptables rule drops every SYN to one port; the client
   (TCP_SYNCNT = 4) retransmits its SYN until it gives up. The gaps between
   SYNs give the initial RTO and its doubling.
2. Data backoff: on an established connection whose smoothed RTT is a few
   microseconds, a rule drops everything sent to the server's port and the
   client writes 100 bytes. The gaps between copies of that segment give the
   first timeout (a tail loss probe, then RTOs) and the doubling. The rule is
   removed after 8 s and the time to delivery is recorded.

Three connections run at once on separate ports, each with its own rule.
Run as root: python3 exp_rto.py > results_rto.json
"""
import json
import platform
import socket
import subprocess
import sys
import threading
import time

from capture import Capture
from tcpinfo import tcp_info

HOST = "127.0.0.1"


def ipt(action, port, syn_only):
    rule = ["INPUT", "-i", "lo", "-p", "tcp", "--dport", str(port)]
    if syn_only:
        rule += ["--syn"]
    subprocess.run(["iptables", "-w", action] + rule + ["-j", "DROP"], check=True)


def syn_backoff(port, out):
    srv = socket.socket()
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind((HOST, port))
    srv.listen()
    c = socket.socket()
    c.setsockopt(socket.IPPROTO_TCP, socket.TCP_SYNCNT, 4)
    t0 = time.monotonic()
    try:
        c.connect((HOST, port))
        res = "connected"
    except OSError as e:
        res = e.strerror
    out[port] = {"result": res, "gave_up_after_s": time.monotonic() - t0}
    c.close()
    srv.close()


def data_backoff(port, out, hold=8.0):
    srv = socket.socket()
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind((HOST, port))
    srv.listen()
    c = socket.socket()
    c.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    c.connect((HOST, port))
    s, _ = srv.accept()
    for _ in range(50):           # ping-pong so SRTT and RTTVAR settle
        c.sendall(b"p")
        s.recv(1)
        s.sendall(b"q")
        c.recv(1)
    before = tcp_info(c)
    ipt("-I", port, False)
    try:
        t0 = time.monotonic()
        c.sendall(b"m" * 100)
        time.sleep(hold)
        mid = tcp_info(c)
    finally:
        ipt("-D", port, False)
    s.settimeout(30)
    got = s.recv(100)
    out[port] = {
        "srtt_us_before": before["rtt"], "rttvar_us_before": before["rttvar"], "rto_us_before": before["rto"],
        "rto_us_during": mid["rto"], "backoff_during": mid["backoff"],
        "delivered_after_unblock_s": time.monotonic() - t0, "bytes": len(got),
    }
    c.close()
    s.close()
    srv.close()


def gaps(segs, port, pred):
    ts = [g["t"] for g in segs if g["dport"] == port and pred(g)]
    return [round(b - a, 4) for a, b in zip(ts, ts[1:])], len(ts)


if __name__ == "__main__":
    syn_ports = [45301, 45302, 45303]
    data_ports = [45311, 45312, 45313]
    res = {"kernel": platform.release(), "syn": {}, "data": {}}
    info = {}
    with Capture(syn_ports + data_ports) as cap:
        for p in syn_ports:
            ipt("-I", p, True)
        try:
            ths = [threading.Thread(target=syn_backoff, args=(p, info)) for p in syn_ports]
            ths += [threading.Thread(target=data_backoff, args=(p, info)) for p in data_ports]
            for t in ths:
                t.start()
            for t in ths:
                t.join()
        finally:
            for p in syn_ports:
                ipt("-D", p, True)
    for p in syn_ports:
        g, n = gaps(cap.segs, p, lambda g: g["flags"] == "S")
        res["syn"][p] = {**info[p], "syn_copies": n, "gaps_s": g}
    for p in data_ports:
        g, n = gaps(cap.segs, p, lambda g: g["len"] == 100)
        res["data"][p] = {**info[p], "copies": n, "gaps_s": g}
    json.dump(res, sys.stdout, indent=1)
