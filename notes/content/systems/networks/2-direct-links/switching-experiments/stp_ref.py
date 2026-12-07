"""Reference model of 802.1D (1998) spanning tree as Linux implements it.

Written separately from the figure's TypeScript model
(quartz-site/plugins/mdx/src/components/switched-lan/model.ts) to check it.
It follows the procedures of net/bridge/br_stp.c, br_stp_timer.c and
br_stp_if.c (Linux 6.18) one by one, with times in integer milliseconds and
BPDUs delivered in FIFO order without delay. Both models fire timers that
fall due together in the same order: by switch, then the hello timer, then
for each port its message age, forward delay and hold timers.

    python3 stp_ref.py            # writes figure_fixtures.json
"""

import json
import random
from collections import deque
from dataclasses import dataclass, field

HELLO, MAX_AGE, FWD, HOLD, INCR = 2000, 20000, 15000, 1000, 4
HOST_COST = 2
DIS, LIS, LRN, FWDG, BLK = "disabled", "listening", "learning", "forwarding", "blocking"


@dataclass
class Port:
    bridge: "Bridge"
    no: int
    cost: int
    peer: "Port | None" = None
    state: str = DIS
    d_root: int = 0
    d_cost: int = 0
    d_bridge: int = 0
    d_port: int = 0
    d_age: int = 0
    t_age: int | None = None
    t_fwd: int | None = None
    t_hold: int | None = None
    pending: bool = False
    name: str = ""

    @property
    def pid(self):
        return (32 << 10) | self.no


@dataclass
class Bridge:
    name: str
    bid: int
    ports: list = field(default_factory=list)
    root: int = 0
    cost: int = 0
    root_port: "Port | None" = None
    t_hello: int | None = None


class Lan:
    def __init__(self, switches, links, hosts):
        self.t = 0
        self.log = []
        self.q = deque()
        self.bridges = [Bridge(n, i) for n, i in switches]
        by = {b.name: b for b in self.bridges}
        for b in self.bridges:
            b.root = b.bid
        self.links = []
        for a, c, cost in links:
            pa = self._port(by[a], cost, f"{a}-{c}")
            pc = self._port(by[c], cost, f"{c}-{a}")
            pa.peer, pc.peer = pc, pa
            self.links.append((pa, pc))
        for h, s in hosts:
            self._port(by[s], HOST_COST, f"{s}-{h}")

    def _port(self, b, cost, name):
        p = Port(b, len(b.ports) + 1, cost, name=name)
        b.ports.append(p)
        return p

    # -- helpers
    def set_state(self, p, s):
        if p.state != s:
            p.state = s
            self.log.append([self.t, p.bridge.name, p.no, s])

    @staticmethod
    def designated(p):
        return p.d_bridge == p.bridge.bid and p.d_port == p.pid

    @staticmethod
    def is_root(b):
        return b.root == b.bid

    def become_designated(self, p):
        b = p.bridge
        p.d_root, p.d_cost, p.d_bridge, p.d_port = b.root, b.cost, b.bid, p.pid

    # -- port selection
    def root_selection(self, b):
        best = None
        for p in b.ports:
            if p.state == DIS or self.designated(p) or b.bid <= p.d_root:
                continue
            key = (p.d_root, p.d_cost + p.cost, p.d_bridge, p.d_port, p.pid)
            if best is None or key < best[0]:
                best = (key, p)
        if best is None:
            b.root_port, b.root, b.cost = None, b.bid, 0
        else:
            p = best[1]
            b.root_port, b.root, b.cost = p, p.d_root, p.d_cost + p.cost

    def designated_selection(self, b):
        for p in b.ports:
            if p.state == DIS:
                continue
            mine = (b.cost, b.bid, p.pid)
            if self.designated(p) or p.d_root != b.root or mine < (p.d_cost, p.d_bridge, p.d_port):
                self.become_designated(p)

    def update(self, b):
        self.root_selection(b)
        self.designated_selection(b)

    def state_selection(self, b):
        for p in b.ports:
            if p.state == DIS:
                continue
            if p is b.root_port or self.designated(p):
                if p is not b.root_port:
                    p.t_age = None
                if p.state == BLK:
                    self.set_state(p, LIS)
                    p.t_fwd = self.t + FWD
            else:
                p.pending = False
                if p.state != BLK:
                    self.set_state(p, BLK)
                    p.t_fwd = None
            if p is b.root_port:
                p.pending = False

    # -- BPDUs
    def send(self, p):
        if p.t_hold is not None:
            p.pending = True
            return
        b = p.bridge
        age = 0 if self.is_root(b) else self.t - b.root_port.d_age + INCR
        if age >= MAX_AGE:
            return
        if p.peer is not None:
            self.q.append((p.peer, (b.root, b.cost, b.bid, p.pid, age)))
        p.pending = False
        p.t_hold = self.t + HOLD

    def generate(self, b):
        for p in b.ports:
            if p.state != DIS and self.designated(p):
                self.send(p)

    def better(self, p, m):
        root, cost, bridge, port, _ = m
        if (root, cost, bridge) != (p.d_root, p.d_cost, p.d_bridge):
            return (root, cost, bridge) < (p.d_root, p.d_cost, p.d_bridge)
        return bridge != p.bridge.bid or port <= p.d_port

    def deliver(self):
        while self.q:
            p, m = self.q.popleft()
            if p.state == DIS:
                continue
            b = p.bridge
            was_root = self.is_root(b)
            if self.better(p, m):
                p.d_root, p.d_cost, p.d_bridge, p.d_port = m[:4]
                p.d_age = self.t - m[4]
                p.t_age = self.t + MAX_AGE - m[4]
                self.update(b)
                self.state_selection(b)
                if was_root and not self.is_root(b):
                    b.t_hello = None
                if p is b.root_port:
                    self.generate(b)
            elif self.designated(p):
                self.send(p)

    def become_root(self, b):
        b.t_hello = self.t + HELLO
        self.generate(b)

    # -- events
    def start(self):
        for b in self.bridges:
            b.t_hello = HELLO
        for b in self.bridges:
            for p in b.ports:
                self.become_designated(p)
                self.set_state(p, BLK)
                p.pending = False
                self.state_selection(b)

    def fail(self, i):
        for p in self.links[i]:
            b = p.bridge
            was_root = self.is_root(b)
            self.become_designated(p)
            self.set_state(p, DIS)
            p.pending = False
            p.t_age = p.t_fwd = p.t_hold = None
            self.update(b)
            self.state_selection(b)
            if self.is_root(b) and not was_root:
                self.become_root(b)
            self.deliver()

    def next_time(self):
        ts = [b.t_hello for b in self.bridges if b.t_hello is not None]
        for b in self.bridges:
            for p in b.ports:
                ts += [x for x in (p.t_age, p.t_fwd, p.t_hold) if x is not None]
        return min(ts) if ts else None

    def fire(self, t):
        self.t = t
        for b in self.bridges:
            if b.t_hello == t:
                b.t_hello = t + HELLO
                self.generate(b)
                self.deliver()
            for p in b.ports:
                if p.t_age == t:
                    p.t_age = None
                    if p.state != DIS:
                        was_root = self.is_root(b)
                        self.become_designated(p)
                        self.update(b)
                        self.state_selection(b)
                        if self.is_root(b) and not was_root:
                            self.become_root(b)
                        self.deliver()
                if p.t_fwd == t:
                    p.t_fwd = None
                    if p.state == LIS:
                        self.set_state(p, LRN)
                        p.t_fwd = t + FWD
                    elif p.state == LRN:
                        self.set_state(p, FWDG)
                if p.t_hold == t:
                    p.t_hold = None
                    if p.pending:
                        self.send(p)
                        self.deliver()


def run(switches, links, hosts, fail=-1, fail_at=41000, end=None):
    end = fail_at + 60000 if end is None else end
    lan = Lan(switches, links, hosts)
    lan.start()
    done = fail < 0
    while True:
        n = lan.next_time()
        if not done and (n is None or n >= fail_at):
            lan.t = fail_at
            lan.fail(fail)
            done = True
            continue
        if n is None or n > end:
            break
        lan.fire(n)
    idx = {b.name: i for i, b in enumerate(lan.bridges)}
    return {
        # one "time/switch index/port number/state letter" item per port state change
        "log": " ".join(f"{t}/{idx[n]}/{no}/{st[0]}" for t, n, no, st in lan.log),
        "final": [[b.name, b.root, b.cost, b.root_port.no if b.root_port else 0] for b in lan.bridges],
    }


def random_case(rng):
    n = rng.randint(3, 7)
    ids = rng.sample(range(1, 200), n)
    switches = [(f"S{i + 1}", ids[i] * 256 + i) for i in range(n)]
    links = []
    for i in range(1, n):  # a random spanning tree first, so the LAN starts connected
        links.append((f"S{rng.randrange(i) + 1}", f"S{i + 1}", rng.choice([2, 4, 4, 19, 100])))
    for _ in range(rng.randint(1, n)):
        a, c = rng.sample(range(n), 2)
        links.append((f"S{a + 1}", f"S{c + 1}", rng.choice([2, 4, 4, 19, 100])))  # may repeat a pair
    rng.shuffle(links)
    hosts = [(chr(65 + k), f"S{rng.randrange(n) + 1}") for k in range(rng.randint(0, 3))]
    fail = rng.randrange(len(links)) if rng.random() < 0.85 else -1
    fail_at = rng.choice([31000, 41000, 41500, 45000, 46999])
    return switches, links, hosts, fail, fail_at


def main():
    lan = (
        [("S1", 4096), ("S2", 8192), ("S3", 12288), ("S4", 16384)],
        [("S1", "S2", 4), ("S1", "S3", 4), ("S2", "S3", 4), ("S3", "S4", 4), ("S2", "S4", 19)],
        [("A", "S4"), ("B", "S2"), ("C", "S3")],
    )
    cases = []
    for fail in range(-1, len(lan[1])):
        cases.append({"name": f"lan-fail-{fail}", "switches": lan[0], "links": lan[1], "hosts": lan[2], "fail": fail, "fail_at": 41000, **run(*lan, fail)})
    rng = random.Random(20261207)
    for k in range(90):
        sw, li, ho, fail, fail_at = random_case(rng)
        cases.append({"name": f"random-{k}", "switches": sw, "links": li, "hosts": ho, "fail": fail, "fail_at": fail_at, **run(sw, li, ho, fail, fail_at)})
    with open("figure_fixtures.json", "w") as f:
        json.dump({"cases": cases}, f, separators=(",", ":"))
    print(len(cases), "cases")


if __name__ == "__main__":
    main()
