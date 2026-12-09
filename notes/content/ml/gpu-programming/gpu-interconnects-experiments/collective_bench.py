"""Ring AllReduce against binomial-tree AllReduce on N local processes.

Each process is one rank. Ranks are connected pairwise by loopback TCP sockets
(TCP_NODELAY). With --rate B (bytes/s) every rank paces its outgoing bytes at
B, as a NIC of egress bandwidth B would: a send of n bytes occupies the link
for n/B seconds and is handed to the kernel only when that time has passed, so
the receiver sees it no earlier than a link of rate B would deliver it. With
--rate 0 nothing is paced.

ring: N-1 ReduceScatter steps and N-1 AllGather steps; in each step every rank
  sends one 1/N chunk to its right neighbour while receiving one from its left.
tree: binomial-tree Reduce to rank 0 (log2 N steps), then binomial-tree
  Broadcast from rank 0 (log2 N steps); every step moves the whole buffer and
  is not pipelined. N must be a power of two.
Both algorithms hand every send to the same sender thread, so they share one
send path and differ only in their schedules.

Each timed run executes `reps` AllReduces back to back (each on a fresh copy of
the input) between two barriers, as nccl-tests does with -n; the run's time is
the slowest rank's elapsed time divided by reps. Every run checks that every
rank ends with the exact elementwise sum.

  python3 collective_bench.py --n 8 --rate 100e6 --runs 5 --launch 0 --out raw/paced-n8-l0.csv
"""

import argparse
import ctypes
import csv
import math
import multiprocessing as mp
import queue
import socket
import threading
import time

import numpy as np

SLICE = 64 * 1024  # bytes handed to the kernel per paced send


def tight_timers():
    """Sets this thread's timer slack to 1 ns so short sleeps end on time."""
    try:
        ctypes.CDLL(None, use_errno=True).prctl(29, 1, 0, 0, 0)  # PR_SET_TIMERSLACK
    except OSError:
        pass


class Rank:
    def __init__(self, rank, n, socks, rate):
        self.rank, self.n, self.socks, self.rate = rank, n, socks, rate
        self.free = 0.0  # time at which the egress link is next idle
        self.jobs = queue.Queue()
        threading.Thread(target=self._sender, daemon=True).start()

    def _sender(self):
        tight_timers()
        while True:
            peer, arr, done = self.jobs.get()
            self.send(peer, arr)
            done.release()

    def send(self, peer, arr):
        mv = memoryview(arr).cast("B")
        s = self.socks[peer]
        for off in range(0, max(len(mv), 1), SLICE):
            piece = mv[off : off + SLICE]
            if self.rate:
                now = time.perf_counter()
                self.free = max(now, self.free) + len(piece) / self.rate
                d = self.free - time.perf_counter()
                if d > 0:
                    time.sleep(d)
            s.sendall(piece)

    def send_async(self, peer, arr):
        done = threading.Semaphore(0)
        self.jobs.put((peer, arr, done))
        return done

    def recv(self, peer, arr):
        mv = memoryview(arr).cast("B")
        s = self.socks[peer]
        got = 0
        while got < len(mv):
            k = s.recv_into(mv[got:], len(mv) - got)
            if k == 0:
                raise ConnectionError("peer closed")
            got += k

    def ring(self, buf, tmp):
        n, r = self.n, self.rank
        right, left = (r + 1) % n, (r - 1) % n
        chunks = np.array_split(buf, n)
        for s in range(n - 1):  # ReduceScatter
            si, ri = (r - s) % n, (r - s - 1) % n
            done = self.send_async(right, chunks[si])
            t = tmp[: len(chunks[ri])]
            self.recv(left, t)
            chunks[ri] += t
            done.acquire()
        for s in range(n - 1):  # AllGather
            si, ri = (r + 1 - s) % n, (r - s) % n
            done = self.send_async(right, chunks[si])
            self.recv(left, chunks[ri])
            done.acquire()

    def tree(self, buf, tmp):
        n, r = self.n, self.rank
        levels = n.bit_length() - 1
        for k in range(levels):  # Reduce to rank 0
            m = 1 << k
            if r % (2 * m) == m:
                self.send_async(r - m, buf).acquire()
                break
            if r % (2 * m) == 0:
                self.recv(r + m, tmp)
                buf += tmp
        for k in reversed(range(levels)):  # Broadcast from rank 0
            m = 1 << k
            if r % (2 * m) == 0:
                self.send_async(r + m, buf).acquire()
            elif r % (2 * m) == m:
                self.recv(r - m, buf)


def connect_mesh(rank, n, listeners):
    socks = {}
    for p in range(rank):
        s = socket.create_connection(("127.0.0.1", listeners[p].getsockname()[1]))
        s.sendall(rank.to_bytes(4, "little"))
        socks[p] = s
    for _ in range(rank + 1, n):
        s, _ = listeners[rank].accept()
        socks[int.from_bytes(s.recv(4, socket.MSG_WAITALL), "little")] = s
    for s in socks.values():
        s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    return socks


def init(rank, elems):
    return ((np.arange(elems, dtype=np.int64) % 251) + 7 * rank).astype(np.float32)


def reps_for(algo, n, size, rate):
    """Enough back-to-back AllReduces for a run of about 30 ms (at most 64)."""
    alpha, bw = 1e-4, rate or 1e9
    steps, per = (2 * (n - 1), size / n) if algo == "ring" else (2 * (n.bit_length() - 1), size)
    est = steps * (alpha + per / bw)
    return max(1, min(64, int(0.03 / est)))


def rank_main(rank, n, listeners, rate, sizes, algos, runs, warmup, barrier, out):
    tight_timers()
    w = Rank(rank, n, connect_mesh(rank, n, listeners), rate)
    for size in sizes:
        elems = size // 4
        start = init(rank, elems)
        want = sum(init(p, elems).astype(np.float64) for p in range(n)).astype(np.float32)
        buf = np.empty(elems, np.float32)
        tmp = np.empty(elems, np.float32)
        for algo in algos:
            fn = w.ring if algo == "ring" else w.tree
            reps = reps_for(algo, n, size, rate)
            for i in range(warmup + runs):
                barrier.wait()
                t0 = time.perf_counter()
                for _ in range(reps):
                    buf[:] = start
                    fn(buf, tmp)
                t1 = time.perf_counter()
                ok = bool(np.array_equal(buf, want))
                if i >= warmup:
                    out.put((algo, size, i - warmup, reps, rank, t1 - t0, ok))
                barrier.wait()
    barrier.wait()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=8)
    ap.add_argument("--rate", type=float, default=100e6, help="egress bytes/s per rank; 0 = unpaced")
    ap.add_argument("--sizes", default=",".join(str(256 << i) for i in range(15)))
    ap.add_argument("--algos", default="ring,tree")
    ap.add_argument("--runs", type=int, default=5)
    ap.add_argument("--warmup", type=int, default=2)
    ap.add_argument("--launch", type=int, default=0)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    assert a.n >= 2 and a.n & (a.n - 1) == 0, "N must be a power of two"
    sizes = [int(s) for s in a.sizes.split(",")]
    algos = a.algos.split(",")
    ctx = mp.get_context("fork")
    listeners = []
    for _ in range(a.n):
        s = socket.socket()
        s.bind(("127.0.0.1", 0))
        s.listen(a.n)
        listeners.append(s)
    barrier, out = ctx.Barrier(a.n), ctx.Queue()
    args = (a.n, listeners, a.rate, sizes, algos, a.runs, a.warmup, barrier, out)
    procs = [ctx.Process(target=rank_main, args=(r, *args)) for r in range(a.n)]
    for p in procs:
        p.start()
    total = len(sizes) * len(algos) * a.runs * a.n
    rows = {}
    for _ in range(total):
        algo, size, run, reps, rank, dt, ok = out.get()
        key = (algo, size, run)
        t, good, _ = rows.get(key, (0.0, True, reps))
        rows[key] = (max(t, dt), good and ok, reps)
    for p in procs:
        p.join()
    with open(a.out, "w", newline="") as f:
        wr = csv.writer(f)
        wr.writerow(["n", "rate", "launch", "algo", "size", "run", "reps", "seconds", "ok"])
        for (algo, size, run), (t, ok, reps) in sorted(rows.items(), key=lambda kv: (kv[0][1], kv[0][0], kv[0][2])):
            wr.writerow([a.n, a.rate, a.launch, algo, size, run, reps, f"{t / reps:.9g}", int(ok)])
    bad = sum(1 for v in rows.values() if not v[1])
    print(f"n={a.n} rate={a.rate:g} launch={a.launch}: {len(rows)} runs, {bad} wrong results")


if __name__ == "__main__":
    main()
