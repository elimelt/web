"""Distributed mutual exclusion algorithms as real processes over TCP.

Each node is a separate OS process. Nodes form a full mesh of TCP connections
on the loopback interface and exchange newline-delimited JSON messages. The
receiver holds every message for a delay D plus uniform jitter in [0, J]
before handing it to the algorithm, keeping per-link FIFO order, so that the
network delay dominates the scheduling noise of a shared machine.

Algorithms: central, ring, lamport, lamport-opt (omits acknowledgments, as
Lamport's footnote allows), ra (Ricart-Agrawala), maekawa (with INQUIRE,
FAILED and RELINQUISH, plus Sanders' extra FAILED), maekawa-basic (voting
only, which can deadlock).

Usage:
  python3 dme_bench.py run --algo ra --n 7 --mode heavy --seed 1 --out r.json
"""

import argparse
import asyncio
import heapq
import json
import os
import random
import sys
import time

now_ns = time.monotonic_ns  # CLOCK_MONOTONIC is system-wide on Linux

# Cyclic (N, K, 1) difference sets: the quorum of node i is {i + d mod N}.
# Every pair of quorums meets in exactly one node (a finite projective plane).
DIFFERENCE_SETS = {
    3: [0, 1],
    7: [0, 1, 3],
    13: [0, 1, 3, 9],
    21: [0, 1, 4, 14, 16],
    31: [0, 1, 3, 8, 12, 18],
}


def quorum(i, n):
    return sorted({(i + d) % n for d in DIFFERENCE_SETS[n]})


# ----------------------------------------------------------------- algorithms

class Algo:
    def __init__(self, node, me, n):
        self.node, self.me, self.n = node, me, n
        self.clock = 0

    def send(self, to, kind, **kw):
        self.clock += 1
        self.node.send(to, {"k": kind, "ts": self.clock, **kw})

    def tick_recv(self, ts):
        self.clock = max(self.clock, ts) + 1

    def peers(self):
        return [j for j in range(self.n) if j != self.me]


class Central(Algo):
    """Coordinator is process n; clients are 0..n-1."""

    def __init__(self, node, me, n):
        super().__init__(node, me, n)
        self.coord = n
        self.queue, self.holder = [], None

    def request(self):
        self.node.send(self.coord, {"k": "req"})

    def release(self):
        self.node.send(self.coord, {"k": "rel"})

    def on_msg(self, frm, m):
        k = m["k"]
        if self.me == self.coord:
            if k == "req":
                if self.holder is None:
                    self.holder = frm
                    self.node.send(frm, {"k": "grant"})
                else:
                    self.queue.append(frm)
            elif k == "rel":
                self.holder = self.queue.pop(0) if self.queue else None
                if self.holder is not None:
                    self.node.send(self.holder, {"k": "grant"})
        elif k == "grant":
            self.node.granted()


class Ring(Algo):
    def __init__(self, node, me, n):
        super().__init__(node, me, n)
        self.wanting = self.holding = False

    def start(self):
        if self.me == 0:
            self.on_token()

    def on_token(self):
        if self.wanting:
            self.holding = True
            self.node.granted()
        else:
            self.node.send((self.me + 1) % self.n, {"k": "token"})

    def request(self):
        self.wanting = True

    def release(self):
        self.wanting = self.holding = False
        self.node.send((self.me + 1) % self.n, {"k": "token"})

    def on_msg(self, frm, m):
        self.on_token()


class Lamport(Algo):
    def __init__(self, node, me, n, omit_acks=False):
        super().__init__(node, me, n)
        self.omit = omit_acks
        self.queue = {}  # node -> request timestamp
        self.last = {j: 0 for j in self.peers()}
        self.max_sent = {j: 0 for j in self.peers()}
        self.my_ts = None
        self.wanting = False

    def send(self, to, kind, ts=None, **kw):
        if ts is None:
            self.clock += 1
            ts = self.clock
        self.max_sent[to] = max(self.max_sent[to], ts)
        self.node.send(to, {"k": kind, "ts": ts, **kw})

    def request(self):
        self.clock += 1
        self.my_ts = self.clock
        self.queue[self.me] = self.my_ts
        self.wanting = True
        for j in self.peers():
            self.send(j, "req", ts=self.my_ts)
        self.check()

    def release(self):
        del self.queue[self.me]
        self.clock += 1
        for j in self.peers():
            self.send(j, "rel", ts=self.clock)

    def on_msg(self, frm, m):
        ts = m["ts"]
        self.tick_recv(ts)
        self.last[frm] = max(self.last[frm], ts)
        if m["k"] == "req":
            self.queue[frm] = ts
            if not (self.omit and self.max_sent[frm] > ts):
                self.send(frm, "ack")
        elif m["k"] == "rel":
            self.queue.pop(frm, None)
        self.check()

    def check(self):
        if not self.wanting:
            return
        head = min(self.queue.items(), key=lambda kv: (kv[1], kv[0]))[0]
        if head == self.me and all(self.last[j] > self.my_ts for j in self.peers()):
            self.wanting = False
            self.node.granted()


class RicartAgrawala(Algo):
    def __init__(self, node, me, n):
        super().__init__(node, me, n)
        self.state = "released"
        self.my_ts = None
        self.replies = 0
        self.deferred = []

    def request(self):
        self.state = "wanted"
        self.clock += 1
        self.my_ts = self.clock
        self.replies = 0
        for j in self.peers():
            self.node.send(j, {"k": "req", "ts": self.my_ts})
        if self.n == 1:
            self.enter()

    def enter(self):
        self.state = "held"
        self.node.granted()

    def release(self):
        self.state = "released"
        for j in self.deferred:
            self.send(j, "reply")
        self.deferred = []

    def on_msg(self, frm, m):
        self.tick_recv(m["ts"])
        if m["k"] == "req":
            mine_first = self.state == "held" or (
                self.state == "wanted" and (self.my_ts, self.me) < (m["ts"], frm))
            if mine_first:
                self.deferred.append(frm)
            else:
                self.send(frm, "reply")
        elif m["k"] == "reply":
            self.replies += 1
            if self.state == "wanted" and self.replies == self.n - 1:
                self.enter()


class Maekawa(Algo):
    """Each node is a requester (asking its quorum) and an arbiter (one vote)."""

    def __init__(self, node, me, n, basic=False):
        super().__init__(node, me, n)
        self.basic = basic
        self.q = quorum(me, n)
        # requester side
        self.my = None  # (ts, me) of the outstanding request
        self.status = {}  # arbiter -> "locked" | "failed" | "pending"
        self.inquired = set()
        self.in_cs = False
        # arbiter side
        self.lock = None  # (ts, node) holding this arbiter's vote
        self.waiting = []  # heap of (ts, node)
        self.failed_sent = set()
        self.inquire_sent = False

    # requester
    def request(self):
        self.clock += 1
        self.my = (self.clock, self.me)
        self.status = {a: "pending" for a in self.q}
        self.inquired = set()
        for a in self.q:
            self.out(a, "req", rts=self.my[0])

    def release(self):
        self.in_cs = False
        req, self.my = self.my, None
        for a in self.q:
            self.out(a, "rel", rts=req[0])

    def out(self, to, kind, **kw):
        # Messages to oneself are delivered immediately and not counted.
        self.clock += 1
        m = {"k": kind, "ts": self.clock, **kw}
        if to == self.me:
            self.on_msg(self.me, m)
        else:
            self.node.send(to, m)

    def maybe_enter(self):
        if self.my and not self.in_cs and all(s == "locked" for s in self.status.values()):
            self.in_cs = True
            self.inquired = set()
            self.node.granted()

    def maybe_relinquish(self):
        if not self.my or self.in_cs:
            return
        if any(s != "locked" for s in self.status.values()) and any(
                s in ("failed", "relinquished") for s in self.status.values()):
            for a in sorted(self.inquired):
                if self.status[a] == "locked":
                    self.status[a] = "relinquished"
                    self.out(a, "relinquish", rts=self.my[0])
            self.inquired = set()

    # arbiter
    def grant_next(self):
        self.inquire_sent = False
        if self.waiting:
            self.lock = heapq.heappop(self.waiting)
            self.failed_sent.discard(self.lock)
            self.out(self.lock[1], "locked", rts=self.lock[0])
        else:
            self.lock = None

    def arbiter_req(self, r):
        if self.lock is None:
            self.lock = r
            self.out(r[1], "locked", rts=r[0])
            return
        heapq.heappush(self.waiting, r)
        if self.basic:
            return
        best = min(self.waiting)
        # Every waiting request outranked by another request learns it failed
        # (this includes Sanders' fix: a request displaced from the head of
        # the queue by a later-arriving, higher-priority one gets FAILED too).
        top = min(best, self.lock)
        for w in self.waiting:
            if w != top and w not in self.failed_sent:
                self.failed_sent.add(w)
                self.out(w[1], "failed", rts=w[0])
        if best < self.lock and not self.inquire_sent:
            self.inquire_sent = True
            self.out(self.lock[1], "inquire", rts=self.lock[0])

    def on_msg(self, frm, m):
        self.tick_recv(m["ts"])
        k, rts = m["k"], m.get("rts")
        if k == "req":
            self.arbiter_req((rts, frm))
        elif k == "rel":
            if self.lock == (rts, frm):
                self.grant_next()
        elif k == "relinquish":
            if self.lock == (rts, frm):
                self.failed_sent.add(self.lock)  # requester knows it lost
                heapq.heappush(self.waiting, self.lock)
                self.grant_next()
        elif k == "locked":
            if self.my and rts == self.my[0]:
                self.status[frm] = "locked"
                self.maybe_enter()
                self.maybe_relinquish()
        elif k == "failed":
            if self.my and rts == self.my[0] and self.status[frm] != "locked":
                self.status[frm] = "failed"
                self.maybe_relinquish()
        elif k == "inquire":
            if self.my and rts == self.my[0] and not self.in_cs and self.status.get(frm) == "locked":
                self.inquired.add(frm)
                self.maybe_relinquish()


def make_algo(name, node, me, n):
    return {
        "central": lambda: Central(node, me, n),
        "ring": lambda: Ring(node, me, n),
        "lamport": lambda: Lamport(node, me, n),
        "lamport-opt": lambda: Lamport(node, me, n, omit_acks=True),
        "ra": lambda: RicartAgrawala(node, me, n),
        "maekawa": lambda: Maekawa(node, me, n),
        "maekawa-basic": lambda: Maekawa(node, me, n, basic=True),
    }[name]()


# ----------------------------------------------------------------- node process

class Node:
    def __init__(self, a):
        self.a = a
        self.me = a.id
        self.total = a.n + (1 if a.algo == "central" else 0)
        self.rng = random.Random(a.seed * 1000 + a.id)
        self.writers = {}
        self.sent = []  # (time_ns, kind)
        self.cs = []  # (request_ns, enter_ns, exit_ns)
        self.grant_fut = None
        self.algo = make_algo(a.algo, self, self.me, a.n)

    def send(self, to, msg):
        self.sent.append((now_ns(), msg["k"]))
        self.writers[to].write((json.dumps(msg) + "\n").encode())

    def granted(self):
        if self.grant_fut and not self.grant_fut.done():
            self.grant_fut.set_result(now_ns())

    async def reader(self, peer, rd):
        q = asyncio.Queue()
        loop = asyncio.get_running_loop()

        async def deliver():
            while True:
                at, msg = await q.get()
                d = at - loop.time()
                if d > 0:
                    await asyncio.sleep(d)
                self.algo.on_msg(peer, msg)

        task = asyncio.create_task(deliver())
        last = 0.0
        D, J = self.a.delay_ms / 1000, self.a.jitter_ms / 1000
        try:
            while True:
                line = await rd.readline()
                if not line:
                    break
                at = max(loop.time() + D + self.rng.uniform(0, J), last)
                last = at
                await q.put((at, json.loads(line)))
        finally:
            await asyncio.sleep(D + J + 0.05)
            task.cancel()

    async def main(self):
        loop = asyncio.get_running_loop()
        conns = asyncio.Queue()

        async def on_conn(rd, wr):
            peer = int((await rd.readline()).decode())
            await conns.put((peer, rd, wr))

        server = await asyncio.start_server(on_conn, "127.0.0.1", 0)
        port = server.sockets[0].getsockname()[1]
        stdin = asyncio.StreamReader()
        await loop.connect_read_pipe(lambda: asyncio.StreamReaderProtocol(stdin), sys.stdin)
        print(f"PORT {port}", flush=True)
        ports = [int(x) for x in (await stdin.readline()).split()[1:]]
        for j in range(self.me):
            rd, wr = await asyncio.open_connection("127.0.0.1", ports[j])
            wr.write(f"{self.me}\n".encode())
            await conns.put((j, rd, wr))
        readers = []
        for _ in range(self.total - 1):
            peer, rd, wr = await conns.get()
            self.writers[peer] = wr
            readers.append((peer, rd))
        for w in self.writers.values():
            w.transport.get_extra_info("socket").setsockopt(6, 1, 1)  # TCP_NODELAY
        print("READY", flush=True)
        await stdin.readline()  # GO
        for peer, rd in readers:
            asyncio.create_task(self.reader(peer, rd))
        if hasattr(self.algo, "start"):
            self.algo.start()

        a = self.a
        requester = self.me < a.n and (a.mode == "heavy" or self.me == 0)
        quota = a.entries if a.mode == "solo" else max(1, a.entries // a.n)

        async def workload():
            if requester:
                await asyncio.sleep(self.rng.uniform(0, (a.stagger_ms or a.delay_ms) / 1000))
                for _ in range(quota):
                    self.grant_fut = loop.create_future()
                    t_req = now_ns()
                    self.algo.request()
                    t_in = await self.grant_fut
                    print("E", flush=True)
                    await asyncio.sleep(a.hold_ms / 1000)
                    t_out = now_ns()
                    self.cs.append((t_req, t_in, t_out))
                    self.algo.release()
                    if a.mode == "solo" and a.gap_ms:
                        await asyncio.sleep(a.gap_ms / 1000)
            print("DONE", flush=True)

        work = asyncio.create_task(workload())
        await stdin.readline()  # STOP, sent when all are done or progress stalls
        work.cancel()
        out = {"id": self.me, "cs": self.cs, "sent": self.sent}
        print("RESULT " + json.dumps(out), flush=True)
        os._exit(0)


# ----------------------------------------------------------------- driver

async def run(a):
    total = a.n + (1 if a.algo == "central" else 0)
    base = [sys.executable, os.path.abspath(__file__), "node"] + [
        f"--{k.replace('_', '-')}={v}" for k, v in vars(a).items()
        if k not in ("cmd", "out", "id", "stall_s")]
    procs = []
    for i in range(total):
        procs.append(await asyncio.create_subprocess_exec(
            *base, f"--id={i}", stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE))
    ports = []
    for p in procs:
        ports.append((await p.stdout.readline()).decode().split()[1])
    for p in procs:
        p.stdin.write(("PEERS " + " ".join(ports) + "\n").encode())
        await p.stdin.drain()
    for p in procs:
        assert (await p.stdout.readline()).strip() == b"READY"
    t_go = now_ns()
    for p in procs:
        p.stdin.write(b"GO\n")
        await p.stdin.drain()

    progress = {"t": time.monotonic(), "done": 0, "entries": 0}
    results = {}

    async def watch(i, p):
        while True:
            line = await p.stdout.readline()
            if not line:
                return
            s = line.decode()
            if s.startswith("E"):
                progress["entries"] += 1
                progress["t"] = time.monotonic()
            elif s.startswith("DONE"):
                progress["done"] += 1
            elif s.startswith("RESULT "):
                results[i] = json.loads(s[7:])
                return

    watchers = [asyncio.create_task(watch(i, p)) for i, p in enumerate(procs)]
    deadlock = False
    while progress["done"] < total:
        await asyncio.sleep(0.05)
        if time.monotonic() - progress["t"] > a.stall_s:
            deadlock = True
            break
    for p in procs:
        p.stdin.write(b"STOP\n")
        await p.stdin.drain()
    await asyncio.wait_for(asyncio.gather(*watchers), 30)
    for p in procs:
        await p.wait()

    cs = sorted((tuple(c) + (r["id"],) for r in results.values() for c in r["cs"]), key=lambda c: c[1])
    overlaps = sum(1 for x, y in zip(cs, cs[1:]) if y[1] < x[2])
    if cs:
        t0 = min(c[0] for c in cs)
        # Release messages are sent right after the last exit is stamped.
        t1 = max(c[2] for c in cs) + 1_000_000
    else:
        t0, t1 = t_go, now_ns()
    sent = [s for r in results.values() for s in r["sent"] if t0 <= s[0] <= t1]
    kinds = {}
    for _, k in sent:
        kinds[k] = kinds.get(k, 0) + 1
    gaps = [(y[1] - x[2]) / 1e6 for x, y in zip(cs, cs[1:]) if y[0] < x[2]]
    resp = [(c[1] - c[0]) / 1e6 for c in cs]
    return {
        "algo": a.algo, "n": a.n, "mode": a.mode, "seed": a.seed,
        "delay_ms": a.delay_ms, "jitter_ms": a.jitter_ms, "hold_ms": a.hold_ms,
        "stagger_ms": a.stagger_ms,
        "entries": len(cs), "deadlock": deadlock, "overlaps": overlaps,
        "messages": len(sent), "by_kind": kinds,
        "msgs_per_entry": len(sent) / len(cs) if cs else None,
        "sync_gaps_ms": gaps, "response_ms": resp,
        "wall_s": (now_ns() - t_go) / 1e9,
    }


def main():
    p = argparse.ArgumentParser()
    p.add_argument("cmd", choices=["run", "node"])
    p.add_argument("--algo", default="ra")
    p.add_argument("--n", type=int, default=7)
    p.add_argument("--mode", choices=["heavy", "solo"], default="heavy")
    p.add_argument("--seed", type=int, default=1)
    p.add_argument("--delay-ms", type=float, default=20.0)
    p.add_argument("--jitter-ms", type=float, default=5.0)
    p.add_argument("--hold-ms", type=float, default=2.0)
    p.add_argument("--gap-ms", type=float, default=0.0)
    p.add_argument("--stagger-ms", type=float, default=0.0,
                   help="spread of first requests (default: one delay)")
    p.add_argument("--entries", type=int, default=60)
    p.add_argument("--stall-s", type=float, default=3.0)
    p.add_argument("--id", type=int, default=0)
    p.add_argument("--out")
    a = p.parse_args()
    if a.cmd == "node":
        asyncio.run(Node(a).main())
    else:
        r = asyncio.run(run(a))
        s = json.dumps(r)
        if a.out:
            with open(a.out, "w") as f:
                f.write(s)
        brief = {k: v for k, v in r.items() if k not in ("sync_gaps_ms", "response_ms")}
        g = sorted(r["sync_gaps_ms"])
        brief["sync_med_ms"] = g[len(g) // 2] if g else None
        rs = sorted(r["response_ms"])
        brief["resp_med_ms"] = rs[len(rs) // 2] if rs else None
        print(json.dumps(brief))


if __name__ == "__main__":
    main()
