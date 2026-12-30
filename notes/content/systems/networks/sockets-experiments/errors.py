"""Provokes every row of the page's two tables of failures, and the facts beside
them.

    unshare -n python3 errors.py > errors.json
"""
import ctypes
import errno
import json
import os
import resource
import signal
import socket
import struct
import subprocess
import time

from nsutil import lo_up, proc_tcp, sysctl

port = 21000


def listener(backlog=5, **opts):
    global port
    port += 1
    l = socket.socket()
    l.bind(("127.0.0.1", port))
    l.listen(backlog)
    return l, ("127.0.0.1", port)


def pair():
    l, addr = listener()
    c = socket.create_connection(addr)
    s, _ = l.accept()
    l.close()
    return c, s


def name(fn):
    try:
        r = fn()
        return f"returned {len(r) if isinstance(r, bytes) else r}"
    except OSError as e:
        return errno.errorcode.get(e.errno) or type(e).__name__


def reset(s):
    s.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))
    s.close()


def in_child(fn):
    r, w = os.pipe()
    pid = os.fork()
    if not pid:
        os.write(w, fn().encode())
        os._exit(0)
    _, status = os.waitpid(pid, 0)
    os.close(w)
    if os.WIFSIGNALED(status):
        return "killed by " + signal.Signals(os.WTERMSIG(status)).name
    return os.read(r, 100).decode()


def sh(cmd):
    subprocess.run(cmd.split(), check=True)


def timed(fn):
    t = time.time()
    return name(fn), round(time.time() - t, 1)


def main():
    lo_up()
    out = {"kernel": os.uname().release}
    out["connect, nobody listens"] = name(lambda: socket.socket().connect(("127.0.0.1", 1)))
    out["connect, no route"] = name(lambda: socket.socket().connect(("192.0.2.1", 80)))

    # An address on this machine's own network that nobody answers for.
    sh("ip link add v0 type veth peer name v1")
    sh("ip addr add 10.77.0.1/24 dev v0")
    sh("ip link set v0 up")
    sh("ip link set v1 up")
    out["connect, no such host on this network, and seconds"] = timed(lambda: socket.socket().connect(("10.77.0.2", 80)))

    l, addr = listener(0)
    held = [socket.socket() for _ in range(4)]
    for h in held:
        h.setblocking(False)
        h.connect_ex(addr)
    sysctl("net.ipv4.tcp_syn_retries", 1)
    sysctl("net.ipv4.tcp_syncookies", 0)
    t = time.time()
    out["connect, SYNs unanswered (tcp_syn_retries = 1)"] = name(lambda: socket.socket().connect(addr))
    out["... after seconds"] = round(time.time() - t, 1)
    n = socket.socket()
    n.setblocking(False)
    out["connect, non-blocking"] = name(lambda: n.connect(addr))
    for h in held + [l, n]:
        h.close()

    l, addr = listener()
    ports = sysctl("net.ipv4.ip_local_port_range")
    sysctl("net.ipv4.ip_local_port_range", "40000 40003")
    busy = [socket.socket() for _ in range(5)]
    out["connect, four local ports, five connections"] = [name(lambda: b.connect(addr)) for b in busy]
    for b in busy:
        b.close()
    sysctl("net.ipv4.ip_local_port_range", ports)
    l, addr = listener()
    out["bind, port taken"] = name(lambda: socket.socket().bind(addr))
    out["bind, not an address of this host"] = name(lambda: socket.socket().bind(("192.0.2.1", 8080)))

    def low():
        os.setuid(65534)
        return name(lambda: socket.socket().bind(("", 80)))
    out["bind, port 80 without the capability"] = in_child(low)

    def full():
        c = socket.create_connection(addr)
        top = max(int(f) for f in os.listdir("/proc/self/fd"))
        resource.setrlimit(resource.RLIMIT_NOFILE, (top, top))
        spare = []
        try:
            while True:
                spare.append(os.dup(0))
        except OSError:
            pass
        return name(lambda: l.accept())
    out["accept, no descriptor left"] = in_child(full)

    c, s = pair()
    reset(s)
    out["recv after a reset"] = name(lambda: c.recv(10))
    out["recv after that"] = name(lambda: c.recv(10))
    c, s = pair()
    reset(s)
    out["send after a reset"] = name(lambda: c.send(b"x"))
    out["send after that"] = name(lambda: c.send(b"x"))

    c, s = pair()
    s.close()
    out["first send after the peer closed"] = name(lambda: c.send(b"x"))
    time.sleep(0.05)
    out["second send after the peer closed"] = name(lambda: c.send(b"x"))

    c, s = pair()
    s.close()
    c.send(b"x")
    time.sleep(0.05)
    out["recv, recv, send after the peer closed and one send"] = [name(lambda: c.recv(10)), name(lambda: c.recv(10)), name(lambda: c.send(b"x"))]
    c, s = pair()
    c.send(b"unread")
    s.send(b"answer")
    s.close()
    out["recv, recv, recv after an answer and then a reset"] = [name(lambda: c.recv(10)) for _ in range(3)]

    def sigpipe():
        signal.signal(signal.SIGPIPE, signal.SIG_DFL)
        c, s = pair()
        s.close()
        c.send(b"x")
        time.sleep(0.05)
        return name(lambda: c.send(b"x"))
    out["the same with SIGPIPE at its default, as in C"] = in_child(sigpipe)

    c, s = pair()
    c.setblocking(False)
    out["recv, non-blocking, nothing there"] = name(lambda: c.recv(10))
    c, s = pair()
    c.setsockopt(socket.SOL_SOCKET, socket.SO_RCVTIMEO, struct.pack("ll", 0, 50000))
    out["recv, SO_RCVTIMEO passed"] = name(lambda: c.recv(10))
    l, addr = listener()
    l.setsockopt(socket.SOL_SOCKET, socket.SO_RCVTIMEO, struct.pack("ll", 0, 50000))
    out["accept, SO_RCVTIMEO passed"] = name(lambda: l.accept())
    c, s = pair()
    c.setsockopt(socket.SOL_SOCKET, socket.SO_SNDTIMEO, struct.pack("ll", 0, 50000))
    out["send, SO_SNDTIMEO passed"] = name(lambda: [c.send(bytes(65536)) for _ in range(1000)])
    # A full accept queue leaves the handshake without an answer.
    l, addr = listener(backlog=0)
    waiting = socket.create_connection(addr)
    c = socket.socket()
    c.setsockopt(socket.SOL_SOCKET, socket.SO_SNDTIMEO, struct.pack("ll", 0, 50000))
    out["connect, SO_SNDTIMEO passed"] = name(lambda: c.connect(addr))
    # A signal whose handler was set without SA_RESTART. Python's own recv would try again.
    signal.signal(signal.SIGALRM, lambda *_: None)
    c, s = pair()
    libc = ctypes.CDLL(None, use_errno=True)
    signal.setitimer(signal.ITIMER_REAL, 0.05)
    got = libc.recv(c.fileno(), ctypes.create_string_buffer(9), 9, 0)
    out["C's recv when a signal arrives first"] = [got, errno.errorcode[ctypes.get_errno()]]
    c, s = pair()
    c.settimeout(0.05)
    out["recv, settimeout passed"] = name(lambda: c.recv(10))
    out["recv before connect"] = name(lambda: socket.socket().recv(10))
    out["send before connect"] = name(lambda: socket.socket().send(b"x"))
    out["accept without listen"] = name(lambda: socket.socket().accept())

    # A descriptor copied by fork keeps the connection open.
    c, s = pair()
    pid = os.fork()
    if not pid:
        time.sleep(0.3)
        os._exit(0)
    s.close()
    c.settimeout(0.1)
    out["recv while a forked child still holds the peer's socket"] = name(lambda: c.recv(10))
    os.waitpid(pid, 0)
    c.settimeout(1)
    out["recv once that child has ended"] = name(lambda: c.recv(10))

    # shutdown ends one direction and leaves the other.
    c, s = pair()
    c.shutdown(socket.SHUT_WR)
    out["peer's recv after shutdown(SHUT_WR)"] = name(lambda: s.recv(10))
    s.send(b"reply")
    out["own recv after shutdown(SHUT_WR)"] = name(lambda: c.recv(10))

    # How much a client can send when the server never calls accept, and where it is.
    runs = []
    for _ in range(5):
        l, addr = listener()
        c = socket.create_connection(addr)
        c.setblocking(False)
        sent, quiet = 0, 0
        while quiet < 20:
            try:
                sent += c.send(bytes(65536))
                quiet = 0
            except BlockingIOError:
                quiet += 1
                time.sleep(0.02)
        rows = [r for r in proc_tcp() if port in r[:2] and r[2] == "ESTABLISHED"]
        runs.append({"sent": sent,
                     "client's kernel": next(tx for lp, _, _, tx, _ in rows if lp != port),
                     "server's kernel": next(rx for lp, _, _, _, rx in rows if lp == port)})
    out["bytes sent to a server that never calls accept"] = runs
    out["tcp_wmem"], out["tcp_rmem"] = sysctl("net.ipv4.tcp_wmem"), sysctl("net.ipv4.tcp_rmem")

    # The client is gone before accept takes it.
    l, addr = listener()
    c = socket.create_connection(addr)
    reset(c)
    time.sleep(0.05)
    s, _ = l.accept()
    out["recv after accepting a connection that was reset in the queue"] = name(lambda: s.recv(10))

    # The other machine disappears: from here on nothing passes between the two.
    c, s = pair()
    d, _s = pair()
    sh("nft add table ip t")
    sh("nft add chain ip t in { type filter hook input priority 0 ; policy drop ; }")
    c.settimeout(1)
    out["recv for 1 s after the peer vanished"] = name(lambda: c.recv(10))
    d.setsockopt(socket.IPPROTO_TCP, socket.TCP_USER_TIMEOUT, 700)
    out["send, recv after the peer vanished (TCP_USER_TIMEOUT = 0.7 s)"] = [name(lambda: d.send(b"x")), name(lambda: d.recv(10))]
    out["listen() default backlog in Python"] = min(socket.SOMAXCONN, 128)
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
