"""One paced TCP connection over loopback, recorded three ways.

    unshare -n python3 lifecycle.py RUN_ID > raw/lifecycle-RUN_ID.json

A server process and a client process follow a fixed script (times in ms
after a common start T0). A sampler process reads /proc/net/tcp every 0.5 ms
and keeps each change of socket state or listener queue length. An AF_PACKET
socket captures every segment on lo. Syscall times come from time.time_ns()
(CLOCK_REALTIME) so they share a clock with the packet timestamps.

  server: socket, bind, listen(4) at 0; accept at 20; recv at 40 (both
          writes are already buffered); recv again (returns b'' on the
          client's FIN); close at 70
  client: socket at 5; connect at 10; send b'hello\\n' and b'world\\n' at 30;
          close at 60
"""

import json
import os
import socket
import sys
import time

from nsutil import Capture, lo_up, proc_tcp, sleep_until, tcp_info

PORT = 18620
MS = 1_000_000
END = 110


def call(log, who, name, fn, *sock_for_state):
    t0 = time.time_ns()
    ret = fn()
    t1 = time.time_ns()
    ev = {"who": who, "call": name, "t_enter": t0, "t_return": t1}
    if isinstance(ret, (bytes, int)) or ret is None:
        ev["ret"] = len(ret) if isinstance(ret, bytes) else ret
    for s in sock_for_state:
        ev.setdefault("states", []).append(tcp_info(s)["state"])
    log.append(ev)
    return ret


def server(T0, w):
    log = []
    sleep_until(T0)
    l = call(log, "server", "socket", lambda: socket.socket(socket.AF_INET, socket.SOCK_STREAM))
    log[-1]["ret"] = l.fileno()
    call(log, "server", "bind", lambda: l.bind(("127.0.0.1", PORT)))
    call(log, "server", "listen", lambda: l.listen(4), l)
    sleep_until(T0 + 20 * MS)
    c, _ = call(log, "server", "accept", l.accept)
    log[-1]["ret"] = c.fileno()
    log[-1]["states"] = [tcp_info(c)["state"]]
    sleep_until(T0 + 40 * MS)
    call(log, "server", "recv", lambda: c.recv(1024), c)
    call(log, "server", "recv", lambda: c.recv(1024), c)
    sleep_until(T0 + 70 * MS)
    call(log, "server", "close", c.close)
    l.close()
    os.write(w, json.dumps(log).encode())
    os.close(w)


def client(T0, w):
    log = []
    sleep_until(T0 + 5 * MS)
    s = call(log, "client", "socket", lambda: socket.socket(socket.AF_INET, socket.SOCK_STREAM))
    log[-1]["ret"] = s.fileno()
    sleep_until(T0 + 10 * MS)
    call(log, "client", "connect", lambda: s.connect(("127.0.0.1", PORT)), s)
    log[-1]["lport"] = s.getsockname()[1]
    sleep_until(T0 + 30 * MS)
    call(log, "client", "send", lambda: s.send(b"hello\n"), s)
    call(log, "client", "send", lambda: s.send(b"world\n"), s)
    sleep_until(T0 + 60 * MS)
    call(log, "client", "close", s.close)
    os.write(w, json.dumps(log).encode())
    os.close(w)


def sampler(T0, w, end_ms=END, period=0.0005):
    """Keep each change seen in /proc/net/tcp, with the read's start and end."""
    seen, out, reads = {}, [], 0
    sleep_until(T0 - 2 * MS)
    while time.time_ns() < T0 + end_ms * MS:
        t0 = time.time_ns()
        rows = proc_tcp()
        t1 = time.time_ns()
        reads += 1
        cur = {}
        for lport, rport, st, tx, rx in rows:
            cur[f"{lport}-{rport}"] = (st, rx if st == "LISTEN" else 0)
        for k, v in cur.items():
            if seen.get(k) != v:
                out.append({"t0": t0, "t1": t1, "sock": k, "state": v[0], "queue": v[1]})
        for k in seen:
            if k not in cur:
                out.append({"t0": t0, "t1": t1, "sock": k, "state": "gone", "queue": 0})
        seen = cur
        time.sleep(period)
    os.write(w, json.dumps({"reads": reads, "changes": out}).encode())
    os.close(w)


def child(fn, T0):
    r, w = os.pipe()
    pid = os.fork()
    if pid == 0:
        os.close(r)
        fn(T0, w)
        os._exit(0)
    os.close(w)
    return pid, r


def read_all(fd):
    chunks = []
    while True:
        b = os.read(fd, 1 << 16)
        if not b:
            break
        chunks.append(b)
    return json.loads(b"".join(chunks))


def main():
    run = int(sys.argv[1]) if len(sys.argv) > 1 else 1
    lo_up()
    cap = Capture()
    T0 = time.time_ns() + 50 * MS
    kids = [child(f, T0) for f in (server, client, sampler)]
    results = [read_all(r) for _, r in kids]
    for pid, _ in kids:
        os.waitpid(pid, 0)
    sleep_until(T0 + END * MS)
    pkts = cap.drain()
    rel = lambda t: (t - T0) / 1000  # µs after T0
    for lst in (results[0], results[1], results[2]["changes"]):
        for e in lst:
            for k in ("t_enter", "t_return", "t0", "t1"):
                if k in e:
                    e[k] = round(rel(e[k]), 1)
    for p in pkts:
        p["t"] = round(rel(p["t"]), 1)
    print(json.dumps({"run": run, "kernel": os.uname().release, "python": sys.version.split()[0],
                      "port": PORT, "unit": "microseconds after T0",
                      "server": results[0], "client": results[1], "samples": results[2],
                      "packets": pkts}, separators=(",", ":")))


if __name__ == "__main__":
    main()
