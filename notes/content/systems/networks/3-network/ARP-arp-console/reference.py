"""Independent reference for the ArpConsole figure.

A second implementation, written from the Linux rules below, of five hosts on
one Ethernet running ARP with the kernel's neighbor state machine at default
settings. It runs the command scripts in SCRIPTS and writes, after every
command, the frames sent and every host's table (address, MAC, state) to
scripts.json. The figure's tests require the TypeScript model to match it.

Rules (net/core/neighbour.c, net/ipv4/arp.c, default sysctls):
- reachable_time: base_reachable_time 30 s randomized to [15, 45) s per host
  (mulberry32, hosts drawn in order A B C R M), redrawn every 300 s.
- Sending to a next hop with no entry, or a FAILED one: INCOMPLETE; the
  packet is queued and a broadcast request goes out now and every 1 s; after
  3 unanswered requests the entry is FAILED and its queue is dropped.
- Sending to a STALE entry uses it and moves it to DELAY for 5 s; DELAY
  without confirmation becomes PROBE, which sends 3 unicast requests to the
  cached MAC 1 s apart and then fails.
- REACHABLE lasts reachable_time from its last confirmation; then DELAY if
  the entry was used in the last 5 s, otherwise STALE.
- A request for one of the host's addresses creates or refreshes the
  requester's entry as STALE and is answered by a unicast reply.
- Any other ARP packet updates an existing entry for its sender address and
  never creates one (arp_accept = 0): REACHABLE for a reply unicast to the
  host, STALE otherwise. A different MAC replaces the cached one only after
  the 1 s lock time since the entry last changed, or for a gratuitous packet.
  A STALE update with the same MAC leaves the state as it is.
- A request from 0.0.0.0 (an RFC 5227 probe) is answered but learned from
  by no one.
- Frames take 1 ms. Each command takes 1 s of simulated time except wait.
  The router forwards; echo requests to other networks are answered 20 ms
  later. Events at equal times run in the order they were scheduled.

    python3 reference.py > scripts.json
"""
import json
import re

BASE, DELAY, RETRANS, LOCK, REDRAW = 30000, 5000, 1000, 1000, 300000
HOSTS = ["A", "B", "C", "R", "M"]
MAC = {h: "00:00:5e:00:53:" + x for h, x in zip(HOSTS, ["0a", "0b", "0c", "01", "66"])}
BCAST = "ff:ff:ff:ff:ff:ff"
ROUTER = "10.0.0.1"


def mulberry32(seed):
    a = seed & 0xFFFFFFFF

    def imul(x, y):
        return (x * y) & 0xFFFFFFFF

    def nxt():
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF
        t = imul(a ^ (a >> 15), 1 | a)
        t = ((t + imul(t ^ (t >> 7), 61 | t)) & 0xFFFFFFFF) ^ t
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296

    return nxt


def local(ip):
    return ip.startswith("10.0.0.")


class Net:
    def __init__(self, seed=826):
        self.t = 0
        self.rand = mulberry32(seed)
        self.ips = {"A": ["10.0.0.2"], "B": ["10.0.0.5"], "C": ["10.0.0.9"], "R": [ROUTER], "M": ["10.0.0.66"]}
        self.neigh = {h: {} for h in HOSTS}
        self.reach = {}
        self.events = []  # (time, order, kind, args)
        self.order = 0
        self.log = []
        self.draw()
        self.at(REDRAW, "redraw")

    def addr(self, h):
        # A host left with no address solicits from 0.0.0.0.
        return self.ips[h][0] if self.ips[h] else "0.0.0.0"

    def draw(self):
        for h in HOSTS:
            self.reach[h] = BASE // 2 + int(self.rand() * BASE)

    def at(self, when, kind, *args):
        self.events.append((when, self.order, kind, args))
        self.order += 1

    def owner(self, mac):
        for h in HOSTS:
            if MAC[h] == mac:
                return h
        return None

    def frame(self, src, dst_mac, **body):
        f = dict(t=self.t, src=src, dst="all" if dst_mac == BCAST else (self.owner(dst_mac) or "all"), dst_mac=dst_mac, **body)
        self.log.append(f)
        for h in HOSTS:
            if h != src and (dst_mac == BCAST or MAC[h] == dst_mac):
                self.at(self.t + 1, "rx", h, f)

    def arp(self, src, op, dst_mac, sha, spa, tpa):
        self.frame(src, dst_mac, op=op, sha=sha, spa=spa, tpa=tpa)

    def new_entry(self, ip, used):
        return {"ip": ip, "mac": None, "state": "INCOMPLETE", "confirmed": 0, "updated": self.t, "used": used, "probes": 0, "timer": None, "queue": []}

    def arm(self, h, e, when):
        e["timer"] = when
        self.at(when, "timer", h, e["ip"])

    def probe(self, h, e):
        dst = e["mac"] if e["state"] == "PROBE" else BCAST
        self.arp(h, 1, dst, MAC[h], self.addr(h), e["ip"])
        e["probes"] += 1

    def ip_out(self, h, pkt):
        hop = pkt["dst"] if local(pkt["dst"]) else ROUTER
        e = self.neigh[h].get(hop)
        if e is None:
            e = self.neigh[h][hop] = self.new_entry(hop, self.t)
        e["used"] = self.t
        if e["state"] == "FAILED":
            e.update(state="INCOMPLETE", mac=None, probes=0, updated=self.t)
        if e["state"] == "INCOMPLETE":
            e["queue"].append(pkt)
            if e["timer"] is None:
                self.probe(h, e)
                self.arm(h, e, self.t + RETRANS)
            return
        if e["state"] == "STALE":
            e.update(state="DELAY", updated=self.t)
            self.arm(h, e, self.t + DELAY)
        self.frame(h, e["mac"], ip=pkt)

    def learn(self, h, e, mac, state, override):
        old = e["state"]
        valid = old not in ("INCOMPLETE", "FAILED")
        if valid and mac != e["mac"] and not override:
            return
        if valid and mac == e["mac"] and state == "STALE":
            state = old
        if mac != e["mac"] or state != old:
            e["updated"] = self.t
        e["mac"], e["state"] = mac, state
        if state == "REACHABLE":
            e["confirmed"] = self.t
            self.arm(h, e, self.t + self.reach[h])
        elif state == "STALE":
            e["timer"] = None
        if not valid:
            e["probes"] = 0
            queued, e["queue"] = e["queue"], []
            for pkt in queued:
                self.frame(h, mac, ip=pkt)

    def rx(self, h, f):
        if "op" in f:
            if f["spa"] in self.ips[h]:
                return
            mine = f["tpa"] in self.ips[h]
            if f["spa"] == "0.0.0.0":
                # RFC 5227 probe: answered, never learned from.
                if f["op"] == 1 and mine:
                    self.arp(h, 2, f["sha"], MAC[h], f["tpa"], f["spa"])
                return
            if f["op"] == 1 and mine and f["spa"] != f["tpa"]:
                e = self.neigh[h].get(f["spa"])
                if e is None:
                    e = self.neigh[h][f["spa"]] = self.new_entry(f["spa"], 0)
                self.learn(h, e, f["sha"], "STALE", True)
                self.arp(h, 2, f["sha"], MAC[h], f["tpa"], f["spa"])
                return
            e = self.neigh[h].get(f["spa"])
            if e is None:
                return
            garp = f["spa"] == f["tpa"]
            state = "REACHABLE" if f["op"] == 2 and f["dst_mac"] == MAC[h] else "STALE"
            self.learn(h, e, f["sha"], state, garp or self.t > e["updated"] + LOCK)
            return
        pkt = f["ip"]
        if pkt["dst"] in self.ips[h]:
            if pkt["kind"] == "echo-request":
                self.ip_out(h, {"src": pkt["dst"], "dst": pkt["src"], "kind": "echo-reply"})
        elif h == "R":
            if local(pkt["dst"]):
                self.ip_out("R", pkt)
            elif pkt["kind"] == "echo-request":
                self.at(self.t + 20, "remote", {"src": pkt["dst"], "dst": pkt["src"], "kind": "echo-reply"})

    def tick(self, h, ip, when):
        e = self.neigh[h].get(ip)
        if e is None or e["timer"] != when:
            return
        e["timer"] = None
        s = e["state"]
        if s == "REACHABLE":
            if self.t < e["confirmed"] + self.reach[h]:
                self.arm(h, e, e["confirmed"] + self.reach[h])
            elif self.t < e["used"] + DELAY:
                e.update(state="DELAY", updated=self.t)
                self.arm(h, e, self.t + DELAY)
            else:
                e.update(state="STALE", updated=self.t)
        elif s == "DELAY":
            if self.t < e["confirmed"] + DELAY:
                e.update(state="REACHABLE", updated=self.t)
                self.arm(h, e, e["confirmed"] + self.reach[h])
            else:
                e.update(state="PROBE", updated=self.t, probes=0)
                self.probe(h, e)
                self.arm(h, e, self.t + RETRANS)
        elif s in ("PROBE", "INCOMPLETE"):
            if e["probes"] >= 3:
                e.update(state="FAILED", updated=self.t, queue=[])
            else:
                self.probe(h, e)
                self.arm(h, e, self.t + RETRANS)

    def advance(self, until):
        while True:
            due = [ev for ev in self.events if ev[0] < until]
            if not due:
                break
            ev = min(due, key=lambda x: (x[0], x[1]))
            self.events.remove(ev)
            self.t = ev[0]
            kind, args = ev[2], ev[3]
            if kind == "rx":
                self.rx(*args)
            elif kind == "timer":
                self.tick(args[0], args[1], ev[0])
            elif kind == "redraw":
                self.draw()
                self.at(ev[0] + REDRAW, "redraw")
            else:
                self.ip_out("R", args[0])
        self.t = until

    def run(self, cmd):
        w = cmd.split()
        ip = lambda s: self.ips[s.upper()][0] if s.upper() in HOSTS else s
        if w[0] == "wait":
            self.advance(self.t + int(float(w[1]) * 1000))
            return
        if w[0] == "move":
            for h in HOSTS:
                self.ips[h] = [x for x in self.ips[h] if x != w[1]]
            self.ips[w[3].upper()].append(w[1])
        else:
            h = w[0].upper()
            if w[1] == "ping":
                self.ip_out(h, {"src": self.ips[h][0], "dst": ip(w[2]), "kind": "echo-request"})
            elif w[1] == "reply":
                to = w[6].upper() if len(w) > 6 else None
                self.arp(h, 2, MAC[to] if to else BCAST, MAC[w[4].upper()], ip(w[2]), self.addr(to) if to else ip(w[2]))
            elif w[1] == "garp":
                a = ip(w[2]) if len(w) > 2 else self.ips[h][0]
                self.arp(h, 1, BCAST, MAC[h], a, a)
            elif w[1] == "flush":
                self.neigh[h] = {}
        self.advance(self.t + 1000)

    def snapshot(self):
        key = lambda ip: [int(x) for x in ip.split(".")]
        return {h: [[e["ip"], e["mac"], e["state"]] for e in sorted(self.neigh[h].values(), key=lambda e: key(e["ip"]))] for h in HOSTS}


SCRIPTS = [
    "A ping C; wait 40; A ping C; wait 10; C ping A; wait 60",
    "A ping 198.51.100.7; B ping 198.51.100.7; M reply 10.0.0.1 is-at M to A; M reply 10.0.0.1 is-at M to C; A ping 198.51.100.7; wait 2",
    "A ping C; move 10.0.0.9 to B; A ping 10.0.0.9; wait 30; A ping 10.0.0.9; wait 5; A ping 10.0.0.9; wait 4; A ping 10.0.0.9; wait 2",
    "A ping C; B ping C; B garp 10.0.0.9; A ping C; wait 30",
    "A ping 10.0.0.77; wait 5; A ping 10.0.0.77; wait 1",
    "M reply 10.0.0.1 is-at M; A ping R; M reply 10.0.0.1 is-at M; wait 1; M reply 10.0.0.1 is-at M; A flush; A ping R",
    "A ping C; wait 290; A ping C; wait 20; A ping C; wait 400; A ping C; wait 9",
]

out = []
for script in SCRIPTS:
    net = Net()
    steps = []
    for cmd in [s.strip() for s in re.split(r"[;\n]", script) if s.strip()]:
        start = len(net.log)
        net.run(cmd)
        frames = [[f["t"], f["src"], f["dst"], f.get("op", 0), f.get("spa", f.get("ip", {}).get("src", "")), f.get("tpa", f.get("ip", {}).get("dst", ""))] for f in net.log[start:]]
        steps.append({"cmd": cmd, "frames": frames, "tables": net.snapshot()})
    out.append({"script": script, "reach": net.reach, "steps": steps})
print(json.dumps(out))
