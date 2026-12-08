"""Data push from a client to R replicas over real TCP sockets on loopback.

Each node is its own OS process. Every outbound link is paced in user space
to T bytes/s: a piece of n bytes handed to a link is released to the socket
when the link would have finished serialising it, max(ready, link_free) + n/T,
plus an optional propagation delay L that does not occupy the link. A node's
links are independent (full-duplex, switched network, as in GFS section 3.2),
except that in the star topology the client's three connections share its
single uplink.

Topologies:
  chain  client -> S1 -> S2 -> S3, each replica forwards every piece of
         `piece` bytes as soon as it has received it (piece = B is
         store-and-forward of the whole buffer)
  star   client sends each piece to all three replicas over one uplink

Timing: CLOCK_MONOTONIC (time.perf_counter on Linux) is system-wide, so the
client's start time and each replica's last-byte arrival time are comparable.

Usage: python3 push.py TOPOLOGY PIECE_BYTES [--bytes B] [--rate-mbps 100]
                       [--latency-ms 0] [--runs 10] [--warmup 2] [--replicas 3]
Prints one JSON object with every run's elapsed time in ms.
"""

import argparse
import json
import multiprocessing as mp
import queue
import socket
import threading
import time

now = time.perf_counter


class Link:
    """A paced outbound link shared by one or more sockets."""

    def __init__(self, rate, latency):
        self.rate = rate
        self.latency = latency
        self.free = 0.0
        self.q = queue.Queue()
        threading.Thread(target=self._run, daemon=True).start()

    def send(self, sock, data, ready=None):
        ready = now() if ready is None else ready
        done = max(ready, self.free) + len(data) / self.rate
        self.free = done
        self.q.put((done + self.latency, sock, data))

    def _run(self):
        while True:
            t, sock, data = self.q.get()
            d = t - now()
            if d > 0:
                time.sleep(d)
            sock.sendall(data)
            self.q.task_done()

    def drain(self):
        self.q.join()


def recv_exact(sock, n, buf):
    view = memoryview(buf)[:n]
    got = 0
    while got < n:
        k = sock.recv_into(view[got:], n - got)
        if k == 0:
            raise EOFError
        got += k
    return bytes(view)


def replica(idx, listener, down_addr, a, report):
    rate, latency = a.rate_mbps * 1e6 / 8, a.latency_ms / 1e3
    up, _ = listener.accept()
    up.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    link = down = None
    if down_addr is not None:
        down = socket.create_connection(down_addr)
        down.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        link = Link(rate, latency)
    buf = bytearray(a.piece)
    for _ in range(a.warmup + a.runs):
        left = a.bytes
        while left:
            n = min(a.piece, left)
            data = recv_exact(up, n, buf)
            t = now()
            left -= n
            if link:
                link.send(down, data, t)
        report.send((idx, t))
    if link:
        link.drain()
    time.sleep(0.1)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("topology", choices=["chain", "star"])
    p.add_argument("piece", type=int)
    p.add_argument("--bytes", type=int, default=1_000_000)
    p.add_argument("--rate-mbps", type=float, default=100.0)
    p.add_argument("--latency-ms", type=float, default=0.0)
    p.add_argument("--runs", type=int, default=10)
    p.add_argument("--warmup", type=int, default=2)
    p.add_argument("--replicas", type=int, default=3)
    a = p.parse_args()
    R = a.replicas
    listeners = []
    for _ in range(R):
        s = socket.socket()
        s.bind(("127.0.0.1", 0))
        s.listen(1)
        listeners.append(s)
    addrs = [s.getsockname() for s in listeners]
    reads, procs = [], []
    for i in range(R):
        r, w = mp.Pipe(duplex=False)
        down = addrs[i + 1] if a.topology == "chain" and i + 1 < R else None
        pr = mp.Process(target=replica, args=(i, listeners[i], down, a, w))
        pr.start()
        procs.append(pr)
        reads.append(r)
    targets = [addrs[0]] if a.topology == "chain" else addrs
    socks = [socket.create_connection(t) for t in targets]
    for s in socks:
        s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    uplink = Link(a.rate_mbps * 1e6 / 8, a.latency_ms / 1e3)
    payload = bytes(range(256)) * (a.piece // 256 + 1)
    elapsed = []
    for run in range(a.warmup + a.runs):
        time.sleep(0.05)
        start = now()
        left, ready = a.bytes, start
        while left:
            n = min(a.piece, left)
            for s in socks:
                uplink.send(s, payload[:n], ready)
            left -= n
        ends = [r.recv()[1] for r in reads]
        if run >= a.warmup:
            elapsed.append((max(ends) - start) * 1e3)
    for pr in procs:
        pr.join()
    print(json.dumps({"topology": a.topology, "piece": a.piece, "bytes": a.bytes,
                      "rate_mbps": a.rate_mbps, "latency_ms": a.latency_ms,
                      "replicas": R, "elapsed_ms": [round(x, 3) for x in elapsed]}))


if __name__ == "__main__":
    mp.set_start_method("fork")
    main()
