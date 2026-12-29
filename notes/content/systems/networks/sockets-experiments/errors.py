"""Provokes every row of the page's error table, and three facts beside it.

    unshare -n python3 errors.py > errors.json
"""
import errno
import json
import os
import resource
import signal
import socket
import struct
import time

from nsutil import lo_up, sysctl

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


def main():
    lo_up()
    out = {"kernel": os.uname().release}
    out["connect, nobody listens"] = name(lambda: socket.socket().connect(("127.0.0.1", 1)))
    out["connect, no route"] = name(lambda: socket.socket().connect(("192.0.2.1", 80)))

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

    # How much a client can send when the server never calls accept.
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
        runs.append(sent)
    out["bytes sent to a server that never calls accept"] = runs
    out["tcp_wmem"], out["tcp_rmem"] = sysctl("net.ipv4.tcp_wmem"), sysctl("net.ipv4.tcp_rmem")
    out["listen() default backlog in Python"] = min(socket.SOMAXCONN, 128)
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
