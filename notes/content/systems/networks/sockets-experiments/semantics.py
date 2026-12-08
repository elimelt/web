"""Small checks of socket-call semantics the note states, each in a fresh
network namespace.

    unshare -n python3 semantics.py > raw/semantics-RUN.json

  rebind      bind() to a port that has a TIME_WAIT socket, with and without
              SO_REUSEADDR, after the server or the client closed first and
              with or without SO_REUSEADDR on the old listener; and bind()
              beside a live listener
  rst         close() with unread received data: the segment sent and what
              the peer's recv() then reports
  coalesce    two 6-byte send() calls, then one recv(1024) 10 ms later
  capacity    connections that complete with nobody calling accept(), for
              listen(backlog), and listen(1000) under somaxconn = 8
  lowport     bind() to port 80 as uid 65534 (no CAP_NET_BIND_SERVICE)
"""

import errno
import json
import os
import socket
import sys
import time

from nsutil import Capture, lo_up, proc_tcp, sysctl, tcp_info

BASE = 18640


def try_bind(port, reuse):
    s = socket.socket()
    if reuse:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    try:
        s.bind(("127.0.0.1", port))
        return "ok"
    except OSError as e:
        return errno.errorcode[e.errno]
    finally:
        s.close()


def rebind(port, server_closes_first, old_reuse):
    l = socket.socket()
    if old_reuse:
        l.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    l.bind(("127.0.0.1", port))
    l.listen(4)
    c = socket.socket()
    c.connect(("127.0.0.1", port))
    a, _ = l.accept()
    first, second = (a, c) if server_closes_first else (c, a)
    first.close()
    time.sleep(0.05)
    second.close()
    time.sleep(0.05)
    l.close()
    states = sorted({st for lp, rp, st, *_ in proc_tcp() if port in (lp, rp)})
    tw_on_port = any(st == "TIME_WAIT" and lp == port for lp, rp, st, *_ in proc_tcp())
    return {"server_closed_first": server_closes_first, "old_listener_reuseaddr": old_reuse,
            "states_left": states,
            "time_wait_on_server_port": tw_on_port,
            "bind_plain": try_bind(port, False), "bind_reuseaddr": try_bind(port, True)}


def beside_listener(port):
    l = socket.socket()
    l.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    l.bind(("127.0.0.1", port))
    l.listen(4)
    r = try_bind(port, True)
    l.close()
    return {"bind_reuseaddr_while_listening": r}


def rst(port, read_first):
    cap = Capture()
    l = socket.socket()
    l.bind(("127.0.0.1", port))
    l.listen(4)
    c = socket.socket()
    c.connect(("127.0.0.1", port))
    a, _ = l.accept()
    c.sendall(b"hello\n")
    time.sleep(0.01)
    if read_first:
        a.recv(1024)
    a.close()
    time.sleep(0.01)
    try:
        got = c.recv(1024)
        res = f"returned {len(got)} bytes"
    except OSError as e:
        res = errno.errorcode[e.errno]
    flags = [p["flags"] for p in cap.drain() if p["sport"] == port]
    cap.close()
    c.close()
    l.close()
    return {"server_read_data_before_close": read_first, "server_segments": flags,
            "client_recv": res}


def coalesce(port):
    l = socket.socket()
    l.bind(("127.0.0.1", port))
    l.listen(4)
    c = socket.socket()
    c.connect(("127.0.0.1", port))
    a, _ = l.accept()
    c.send(b"hello\n")
    c.send(b"world\n")
    time.sleep(0.01)
    n = len(a.recv(1024))
    for s in (c, a, l):
        s.close()
    return n


def capacity(port, backlog, n=12):
    l = socket.socket()
    l.bind(("127.0.0.1", port))
    l.listen(backlog)
    limit = tcp_info(l)["sacked"]
    cs = []
    for _ in range(n):
        c = socket.socket()
        c.setblocking(False)
        c.connect_ex(("127.0.0.1", port))
        cs.append(c)
    time.sleep(0.05)
    est = sum(tcp_info(c)["state"] == "ESTABLISHED" for c in cs)
    syn = sum(tcp_info(c)["state"] == "SYN_SENT" for c in cs)
    q = tcp_info(l)["unacked"]
    for c in cs:
        c.close()
    l.close()
    return {"listen_arg": backlog, "somaxconn": int(sysctl("net.core.somaxconn")),
            "limit": limit, "queued": q, "client_established": est, "client_syn_sent": syn}


def lowport():
    r, w = os.pipe()
    pid = os.fork()
    if pid == 0:
        os.setuid(65534)
        os.write(w, try_bind(80, False).encode())
        os._exit(0)
    os.waitpid(pid, 0)
    os.close(w)
    return {"uid": 65534, "bind_port_80": os.read(r, 100).decode(),
            "ip_unprivileged_port_start": int(sysctl("net.ipv4.ip_unprivileged_port_start"))}


def main():
    lo_up()
    out = {"kernel": os.uname().release, "python": sys.version.split()[0],
           "ip_local_port_range": sysctl("net.ipv4.ip_local_port_range")}
    out["rebind"] = [rebind(BASE, True, False), rebind(BASE + 1, False, False),
                     rebind(BASE + 6, True, True), beside_listener(BASE + 2)]
    out["rst"] = [rst(BASE + 3, False), rst(BASE + 4, True)]
    out["coalesce"] = [coalesce(BASE + 30 + i) for i in range(5)]
    out["capacity"] = [capacity(BASE + 10 + b, b) for b in (0, 1, 2, 4, 8)]
    sysctl("net.core.somaxconn", 8)
    out["capacity"].append(capacity(BASE + 20, 1000))
    out["lowport"] = lowport()
    print(json.dumps(out, separators=(",", ":")))


if __name__ == "__main__":
    main()
