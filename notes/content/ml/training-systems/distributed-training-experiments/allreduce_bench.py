"""Ring AllReduce against a parameter-server AllReduce, on N local processes.

Each process is one worker. Workers talk over loopback TCP sockets. With
--rate B (bytes/s), every process paces its outgoing bytes and its incoming
bytes at B, as a full-duplex NIC of bandwidth B would, so the per-link
bandwidth of the alpha-beta model is known. With --rate 0 nothing is paced and
the CPU and memory of the host are the limit.

Ring: N-1 ReduceScatter steps, then N-1 AllGather steps; in every step each
worker sends one 1/N chunk to its right neighbour while it receives one from
its left neighbour.
Parameter server: every worker sends its whole buffer to worker 0, which sums
them and sends the sum back to every worker.

Every run checks that every worker ends with the exact elementwise sum.

  python3 allreduce_bench.py --n 4 --rate 200e6 --runs 7 --out ring-ps-n4.csv
"""

import argparse
import csv
import multiprocessing as mp
import os
import queue
import socket
import sys
import threading
import time

import numpy as np

SLICE = 64 * 1024  # bytes per paced send


class Pacer:
    """A link of `rate` bytes/s shared by all threads of one process and direction."""

    def __init__(self, rate):
        self.rate = rate
        self.t = 0.0
        self.lock = threading.Lock()

    def wait(self, n):
        """Blocks until n more bytes fit on the link.

        A token bucket one slice deep: a busy link runs at exactly `rate` even
        when a sleep overshoots, and an idle link starts again at once.
        """
        if not self.rate:
            return
        with self.lock:
            start = max(time.perf_counter() - SLICE / self.rate, self.t)
            self.t = start + n / self.rate
            target = self.t
        d = target - time.perf_counter()
        if d > 0:
            time.sleep(d)


class Worker:
    def __init__(self, rank, n, socks, rate):
        self.rank, self.n, self.socks = rank, n, socks
        self.egress, self.ingress = Pacer(rate), Pacer(rate)
        self.jobs = queue.Queue()
        self.pool = [threading.Thread(target=self._run, daemon=True) for _ in range(max(1, n - 1))]
        for t in self.pool:
            t.start()

    def _run(self):
        while True:
            fn, args, done = self.jobs.get()
            fn(*args)
            done.release()

    def spawn(self, fn, *args):
        done = threading.Semaphore(0)
        self.jobs.put((fn, args, done))
        return done

    def send(self, peer, arr):
        mv = memoryview(arr).cast("B")
        s = self.socks[peer]
        for off in range(0, len(mv), SLICE):
            piece = mv[off : off + SLICE]
            self.egress.wait(len(piece))
            s.sendall(piece)

    def recv(self, peer, arr):
        mv = memoryview(arr).cast("B")
        s = self.socks[peer]
        got = 0
        while got < len(mv):
            k = s.recv_into(mv[got:], min(SLICE, len(mv) - got))
            if k == 0:
                raise ConnectionError("peer closed")
            got += k
            self.ingress.wait(k)

    def ring(self, buf, tmp):
        n, r = self.n, self.rank
        right, left = (r + 1) % n, (r - 1) % n
        chunks = np.array_split(buf, n)
        for s in range(n - 1):  # ReduceScatter
            si, ri = (r - s) % n, (r - s - 1) % n
            done = self.spawn(self.send, right, chunks[si])
            t = tmp[: len(chunks[ri])]
            self.recv(left, t)
            chunks[ri] += t
            done.acquire()
        for s in range(n - 1):  # AllGather
            si, ri = (r + 1 - s) % n, (r - s) % n
            done = self.spawn(self.send, right, chunks[si])
            self.recv(left, chunks[ri])
            done.acquire()

    def ps(self, buf, tmps):
        n, r = self.n, self.rank
        if r != 0:
            self.send(0, buf)
            self.recv(0, buf)
            return
        dones = [self.spawn(self.recv, p, tmps[p - 1]) for p in range(1, n)]
        for p, d in zip(range(1, n), dones):
            d.acquire()
            buf += tmps[p - 1]
        dones = [self.spawn(self.send, p, buf) for p in range(1, n)]
        for d in dones:
            d.acquire()


def connect_mesh(rank, n, listeners):
    socks = {}
    lst = listeners[rank]
    for p in range(rank):  # connect to lower ranks
        s = socket.create_connection(("127.0.0.1", listeners[p].getsockname()[1]))
        s.sendall(rank.to_bytes(4, "little"))
        socks[p] = s
    for _ in range(rank + 1, n):
        s, _ = lst.accept()
        p = int.from_bytes(s.recv(4, socket.MSG_WAITALL), "little")
        socks[p] = s
    for s in socks.values():
        s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    return socks


def init(rank, elems):
    return ((np.arange(elems, dtype=np.int64) % 251) + 7 * rank).astype(np.float32)


def worker_main(rank, n, listeners, rate, sizes, runs, warmup, barrier, out):
    socks = connect_mesh(rank, n, listeners)
    w = Worker(rank, n, socks, rate)
    for size in sizes:
        elems = size // 4
        start = init(rank, elems)
        want = sum(init(p, elems).astype(np.float64) for p in range(n)).astype(np.float32)
        buf = np.empty(elems, np.float32)
        tmp = np.empty(elems // n + 1, np.float32)
        tmps = [np.empty(elems, np.float32) for _ in range(n - 1)] if rank == 0 else None
        for algo in ("ring", "ps"):
            for i in range(warmup + runs):
                buf[:] = start
                barrier.wait()
                t0 = time.perf_counter()
                if algo == "ring":
                    w.ring(buf, tmp)
                else:
                    w.ps(buf, tmps)
                t1 = time.perf_counter()
                ok = bool(np.array_equal(buf, want))
                if i >= warmup:
                    out.put((algo, size, i - warmup, rank, t0, t1, ok))
                barrier.wait()
        del tmps
    barrier.wait()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=4)
    ap.add_argument("--rate", type=float, default=200e6, help="bytes/s per direction per process; 0 = unpaced")
    ap.add_argument("--sizes", default=",".join(str(4096 * 4**i) for i in range(7)) + "," + str(32 << 20))
    ap.add_argument("--runs", type=int, default=7)
    ap.add_argument("--warmup", type=int, default=2)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    sizes = [int(s) for s in a.sizes.split(",")]
    ctx = mp.get_context("fork")
    listeners = []
    for _ in range(a.n):
        s = socket.socket()
        s.bind(("127.0.0.1", 0))
        s.listen(a.n)
        listeners.append(s)
    barrier = ctx.Barrier(a.n)
    out = ctx.Queue()
    procs = [ctx.Process(target=worker_main, args=(r, a.n, listeners, a.rate, sizes, a.runs, a.warmup, barrier, out)) for r in range(a.n)]
    for p in procs:
        p.start()
    rows = {}
    expected = len(sizes) * 2 * a.runs * a.n
    for _ in range(expected):
        algo, size, run, rank, t0, t1, ok = out.get()
        rows.setdefault((algo, size, run), []).append((t0, t1, ok))
    for p in procs:
        p.join()
    with open(a.out, "w", newline="") as f:
        wr = csv.writer(f, lineterminator="\n")
        wr.writerow(["n", "rate", "algo", "bytes", "run", "seconds", "correct"])
        for (algo, size, run), v in sorted(rows.items(), key=lambda kv: (kv[0][1], kv[0][0], kv[0][2])):
            t = max(e for _, e, _ in v) - min(s for s, _, _ in v)
            wr.writerow([a.n, int(a.rate), algo, size, run, f"{t:.6f}", all(ok for *_, ok in v)])
    print(f"wrote {a.out}", file=sys.stderr)


if __name__ == "__main__":
    main()
