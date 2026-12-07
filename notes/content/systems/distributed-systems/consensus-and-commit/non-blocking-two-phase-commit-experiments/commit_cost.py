"""What non-blocking commit costs on the commit path: 2PC, 3PC and Paxos
Commit (F = 1) as separate processes on one machine, talking over TCP on
localhost, each with its own log file. A forced write is a pwrite followed by
fdatasync on a preallocated file. Transactions run one at a time and every
participant votes yes.

  2pc    C: PREPARE -> N YES -> force COMMIT (commit point) -> COMMIT.
  3pc    C: PREPARE -> N YES -> PRE-COMMIT -> N ACK -> force COMMIT
         (commit point) -> COMMIT. PRE-COMMIT is not logged (BHG 7.5).
  paxos  Paxos Commit with three acceptors: the leader process also runs
         acceptor A1; A2 is a separate process; A3 is needed only after a
         failure and is not started. C sends PREPARE; each participant forces
         its prepared record and sends a ballot 0 phase 2a message to A1 and
         A2; each acceptor forces an accept record and sends phase 2b to the
         leader. The commit point is the leader seeing both acceptors' 2b for
         every participant; it then sends COMMIT. An acceptor forces once for
         all the 2a messages waiting on its sockets (group commit).

In every protocol a participant, on COMMIT, forces a commit record and
releases its locks. Commit latency: from the start of a transaction to its
commit point, at the coordinator. Lock hold: in each participant, from
receiving PREPARE to releasing its locks.

Run:  python3 commit_cost.py --txns 1000 --warmup 100 --reps 5 --out cost.json
"""

from __future__ import annotations

import argparse
import json
import multiprocessing as mp
import os
import platform
import random
import selectors
import socket
import struct
import sys
import tempfile
import time

PREPARE, YES, PRECOMMIT, ACK, COMMIT, P2A, P2B, STATS, QUIT, HELLO = range(10)
MSG = struct.Struct("!BQI")  # kind, txn, participant index
RECORD = 64
LOG_BYTES = 8 << 20


class Log:
    def __init__(self, path: str):
        self.fd = os.open(path, os.O_RDWR | os.O_CREAT | os.O_TRUNC, 0o600)
        os.posix_fallocate(self.fd, 0, LOG_BYTES)
        os.fsync(self.fd)
        self.off = 0
        self.forced = 0

    def write(self, kind: bytes, txn: int, force: bool) -> None:
        os.pwrite(self.fd, (kind + b" %d" % txn).ljust(RECORD, b"."), self.off)
        self.off = (self.off + RECORD) % LOG_BYTES
        if force:
            os.fdatasync(self.fd)
            self.forced += 1

    def close(self) -> None:
        os.close(self.fd)


def recv_exact(sock: socket.socket, n: int) -> bytes:
    buf = b""
    while len(buf) < n:
        chunk = sock.recv(n - len(buf))
        if not chunk:
            raise ConnectionError("peer closed")
        buf += chunk
    return buf


def listen() -> socket.socket:
    srv = socket.socket()
    srv.bind(("127.0.0.1", 0))
    srv.listen(64)
    return srv


def connect(port: int, me: int) -> socket.socket:
    s = socket.create_connection(("127.0.0.1", port))
    s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    s.sendall(MSG.pack(HELLO, 0, me))
    return s


def accept_peers(srv: socket.socket, count: int) -> dict[int, socket.socket]:
    """Accepts count connections; returns them keyed by the id each sent in its HELLO."""
    peers = {}
    for _ in range(count):
        c, _ = srv.accept()
        c.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        _, _, who = MSG.unpack(recv_exact(c, MSG.size))
        peers[who] = c
    return peers


def send_stats(sock: socket.socket, blob: dict) -> None:
    data = json.dumps(blob).encode()
    sock.sendall(struct.pack("!I", len(data)) + data)


def read_stats(sock: socket.socket) -> dict:
    size = struct.unpack("!I", recv_exact(sock, 4))[0]
    return json.loads(recv_exact(sock, size))


# Ids: coordinator/leader 0, participants 1..N, acceptor A2 = 1000.
A2 = 1000


def participant(me: int, ports, logdir: str, protocol: str) -> None:
    c = connect(ports["C"], me)
    a2 = connect(ports["A2"], me) if protocol == "paxos" else None
    log = Log(os.path.join(logdir, f"p{me}.log"))
    holds, start = [], {}
    while True:
        kind, txn, _ = MSG.unpack(recv_exact(c, MSG.size))
        if kind == PREPARE:
            start[txn] = time.perf_counter_ns()  # locks are held from here
            log.write(b"PREPARED", txn, force=True)
            if protocol == "paxos":
                m = MSG.pack(P2A, txn, me)
                c.sendall(m)  # to acceptor A1, on the leader's host
                a2.sendall(m)
            else:
                c.sendall(MSG.pack(YES, txn, me))
        elif kind == PRECOMMIT:
            c.sendall(MSG.pack(ACK, txn, me))
        elif kind == COMMIT:
            log.write(b"COMMIT", txn, force=True)
            holds.append(time.perf_counter_ns() - start.pop(txn))
        elif kind == STATS:
            send_stats(c, {"holds": holds, "forced": log.forced})
            holds, log.forced = [], 0
        elif kind == QUIT:
            break
    log.close()


def acceptor2(srv: socket.socket, n: int, port_c: int, logdir: str) -> None:
    peers = accept_peers(srv, n)
    c = connect(port_c, A2)
    log = Log(os.path.join(logdir, "a2.log"))
    sel = selectors.DefaultSelector()
    for s in peers.values():
        sel.register(s, selectors.EVENT_READ)
    sel.register(c, selectors.EVENT_READ)
    while True:
        batch = []
        for key, _ in sel.select():
            try:
                kind, txn, who = MSG.unpack(recv_exact(key.fileobj, MSG.size))
            except ConnectionError:  # a participant exited
                sel.unregister(key.fileobj)
                continue
            if kind == STATS:
                send_stats(c, {"forced": log.forced})
                log.forced = 0
            elif kind == QUIT:
                log.close()
                return
            else:
                batch.append((txn, who))
        if batch:
            for txn, who in batch:
                log.write(b"ACCEPT", txn, force=False)
            log.write(b"SYNC", batch[0][0], force=True)
            for txn, who in batch:
                c.sendall(MSG.pack(P2B, txn, who))


def run_config(protocol: str, n: int, txns: int, warmup: int, logdir: str) -> dict:
    ctx = mp.get_context("fork")
    srv = listen()
    ports = {"C": srv.getsockname()[1]}
    procs = []
    if protocol == "paxos":
        srv2 = listen()
        ports["A2"] = srv2.getsockname()[1]
        procs.append(ctx.Process(target=acceptor2, args=(srv2, n, ports["C"], logdir), daemon=True))
    for i in range(1, n + 1):
        procs.append(ctx.Process(target=participant, args=(i, ports, logdir, protocol), daemon=True))
    for p in procs:
        p.start()
    peers = accept_peers(srv, n + (1 if protocol == "paxos" else 0))
    parts = [peers[i] for i in range(1, n + 1)]
    a2 = peers.get(A2)
    sel = selectors.DefaultSelector()
    for s in peers.values():
        sel.register(s, selectors.EVENT_READ)
    log = Log(os.path.join(logdir, "c.log"))
    messages = 0

    def await_all(kind: int, txn: int) -> None:
        pending = set(range(1, n + 1))
        while pending:
            for key, _ in sel.select():
                k, t, who = MSG.unpack(recv_exact(key.fileobj, MSG.size))
                assert k == kind and t == txn, (k, t, kind, txn)
                pending.discard(who)

    def paxos_round(txn: int) -> None:
        # Acceptor A1 runs here; A2's 2b arrive over its socket.
        need = {i: 2 for i in range(1, n + 1)}
        while any(need.values()):
            batch = []
            for key, _ in sel.select():
                k, t, who = MSG.unpack(recv_exact(key.fileobj, MSG.size))
                assert t == txn and k in (P2A, P2B), (k, t, txn)
                if k == P2A:
                    batch.append(who)
                else:
                    need[who] -= 1
            if batch:
                for who in batch:
                    log.write(b"ACCEPT", txn, force=False)
                log.write(b"SYNC", txn, force=True)
                for who in batch:
                    need[who] -= 1  # A1's 2b, delivered locally

    def reset_counters() -> None:
        for s in parts + ([a2] if a2 else []):
            s.sendall(MSG.pack(STATS, 0, 0))
            read_stats(s)

    latencies = []
    for txn in range(warmup + txns):
        if txn == warmup:
            log.forced, messages = 0, 0
            reset_counters()
        t0 = time.perf_counter_ns()
        for s in parts:
            s.sendall(MSG.pack(PREPARE, txn, 0))
        messages += n
        if protocol == "paxos":
            paxos_round(txn)
            messages += 2 * n + n  # 2a to A1 and A2, 2b from A2
        else:
            await_all(YES, txn)
            messages += n
            if protocol == "3pc":
                for s in parts:
                    s.sendall(MSG.pack(PRECOMMIT, txn, 0))
                await_all(ACK, txn)
                messages += 2 * n
            log.write(b"COMMIT", txn, force=True)
        t_commit = time.perf_counter_ns()
        for s in parts:
            s.sendall(MSG.pack(COMMIT, txn, 0))
        messages += n
        if txn >= warmup:
            latencies.append((t_commit - t0) / 1000)

    holds, forced = [], log.forced
    for s in parts + ([a2] if a2 else []):
        s.sendall(MSG.pack(STATS, 0, 0))
        blob = read_stats(s)
        holds += blob.get("holds", [])
        forced += blob["forced"]
    for s in parts + ([a2] if a2 else []):
        s.sendall(MSG.pack(QUIT, 0, 0))
    for p in procs:
        p.join(timeout=10)
    for s in peers.values():
        s.close()
    srv.close()
    log.close()
    for f in os.listdir(logdir):
        os.remove(os.path.join(logdir, f))
    return {
        "protocol": protocol,
        "n": n,
        "latency_us": latencies,
        "hold_us": [h / 1000 for h in holds],
        "messages_per_txn": messages / txns,
        "forced_per_txn": forced / txns,
    }


def fsync_baseline(logdir: str, count: int) -> list[float]:
    log = Log(os.path.join(logdir, "baseline.log"))
    out = []
    for i in range(count):
        t = time.perf_counter_ns()
        log.write(b"X", i, force=True)
        out.append((time.perf_counter_ns() - t) / 1000)
    log.close()
    os.remove(os.path.join(logdir, "baseline.log"))
    return out


def median(xs):
    s = sorted(xs)
    return s[len(s) // 2]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--txns", type=int, default=1000)
    ap.add_argument("--warmup", type=int, default=100)
    ap.add_argument("--reps", type=int, default=5)
    ap.add_argument("--ns", default="1,2,4,8")
    ap.add_argument("--protocols", default="2pc,3pc,paxos")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--out", default="cost.json")
    ap.add_argument("--logdir", default=None, help="where the log files go (default: a temp dir in the cwd)")
    args = ap.parse_args()
    logdir = tempfile.mkdtemp(prefix="nbc-logs-", dir=args.logdir or os.getcwd())
    rng = random.Random(args.seed)
    started = time.time()
    reps = []
    for rep in range(args.reps):
        configs = [(p, n) for p in args.protocols.split(",") for n in map(int, args.ns.split(","))]
        rng.shuffle(configs)
        baseline = fsync_baseline(logdir, 1000)
        runs = []
        for p, n in configs:
            r = run_config(p, n, args.txns, args.warmup, logdir)
            runs.append(r)
            print(f"rep {rep} {p:5s} n={n} p50 {median(r['latency_us']):7.1f} us hold {median(r['hold_us']):7.1f} us"
                  f" msgs {r['messages_per_txn']:.0f} forced {r['forced_per_txn']:.1f}", flush=True)
        reps.append({"fsync_us": baseline, "runs": runs})
    os.rmdir(logdir)
    env = {"logdir": os.path.abspath(args.logdir or os.getcwd()), "python": sys.version.split()[0], "platform": platform.platform(), "cpus": os.cpu_count(),
           "txns": args.txns, "warmup": args.warmup, "reps": args.reps, "seconds": round(time.time() - started, 1)}
    with open(args.out, "w") as f:
        json.dump({"env": env, "reps": reps}, f)
    print(json.dumps(env))


if __name__ == "__main__":
    main()
