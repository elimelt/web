"""Independent reference for the mesi-stepper figure.

A message-passing simulation of a three-hop directory protocol for one cache
line (MSI, MESI, MOESI, MESIF). Unlike the figure's model, which computes each
operation's effects directly, this one queues messages and lets the directory
and each cache react to the message in front of it, so states and message
counts emerge from per-message handlers. Run it to write the test fixture:

    python3 mesi_reference.py ../../../../quartz-site/plugins/mdx/test/mesi-stepper.fixture.json
"""
import json
import random
import sys
from collections import deque

DIR = -1


class Sim:
    def __init__(self, protocol, n):
        self.p, self.n = protocol, n
        self.state = ["I"] * n
        self.ver = [None] * n
        self.mem = 0
        self.latest = 0
        self.owner = -1
        self.sharers = set()
        self.counts = dict(messages=0, invalidations=0, fromCache=0, fromMemory=0, writebacks=0)
        self.q = deque()
        self.log = []

    # -- messaging -------------------------------------------------------
    def send(self, frm, to, kind, **payload):
        self.q.append((frm, to, kind, payload))
        self.log.append((frm, to, kind))

    def drain(self):
        while self.q:
            frm, to, kind, pl = self.q.popleft()
            if to == DIR:
                self.dir_recv(frm, kind, pl)
            else:
                self.cache_recv(to, frm, kind, pl)

    # -- processor side --------------------------------------------------
    def op(self, c, op):
        s = self.state[c]
        self.pending = None
        if op == "load":
            if s != "I":
                return
            self.pending = dict(core=c, op="load", have_data=False, acks_needed=None, acks=0)
            self.send(c, DIR, "GetS")
        elif op == "store":
            if s == "M":
                pass
            elif s == "E":
                self.state[c] = "M"
            else:
                self.pending = dict(core=c, op="store", have_data=s != "I", acks_needed=None, acks=0)
                self.send(c, DIR, "GetM" if s == "I" else "Upgrade")
        else:
            if s == "I":
                return
            if s == "S":
                self.state[c] = "I"
                self.ver[c] = None
                return
            self.send(c, DIR, "Put" + s, data=self.ver[c] if s in "MO" else None)
        self.drain()
        if op == "store":
            self.latest += 1
            self.ver[c] = self.latest
            self.state[c] = "M"

    # -- directory -------------------------------------------------------
    def dir_recv(self, frm, kind, pl):
        p = self.p
        if kind == "GetS":
            if self.owner >= 0:
                self.send(DIR, self.owner, "Fwd-GetS", req=frm)
            else:
                self.counts["fromMemory"] += 1
                self.sharers.discard(frm)
                others = len(self.sharers) > 0
                if p == "MSI" or (others and p != "MESIF"):
                    grant = "S"
                    self.sharers.add(frm)
                else:
                    grant = "F" if others else "E"
                    self.owner = frm
                self.send(DIR, frm, "Data", ver=self.mem, grant=grant, acks=0)
        elif kind in ("GetM", "Upgrade"):
            sharers = sorted(t for t in self.sharers if t != frm)
            owner = self.owner if self.owner != frm else -1
            if kind == "Upgrade":
                inv = sorted(sharers + ([owner] if owner >= 0 else []))
                for t in inv:
                    self.send(DIR, t, "Inv", req=frm)
                self.send(DIR, frm, "Ack-count", acks=len(inv))
            elif owner >= 0:
                self.send(DIR, owner, "Fwd-GetM", req=frm)
                for t in sharers:
                    self.send(DIR, t, "Inv", req=frm)
                if sharers:
                    self.send(DIR, frm, "Ack-count", acks=len(sharers))
                else:
                    self.pending["acks_needed"] = 0  # the owner's Data says no acks
            else:
                self.counts["fromMemory"] += 1
                for t in sharers:
                    self.send(DIR, t, "Inv", req=frm)
                self.send(DIR, frm, "Data", ver=self.mem, grant="M", acks=len(sharers))
            self.owner = frm
            self.sharers = set()
        elif kind.startswith("Put"):
            if pl.get("data") is not None:
                self.mem = pl["data"]
                self.counts["writebacks"] += 1
            self.owner = -1
            self.state[frm] = "I"
            self.ver[frm] = None
            self.send(DIR, frm, "Put-Ack")
        elif kind == "Data":  # owner's copy on a downgrade to S
            self.mem = pl["ver"]
            self.counts["writebacks"] += 1

    # -- caches ----------------------------------------------------------
    def cache_recv(self, c, frm, kind, pl):
        p = self.p
        if kind == "Fwd-GetS":
            s = self.state[c]
            req = pl["req"]
            self.counts["fromCache"] += 1
            if p == "MOESI":
                nxt = "S" if s == "E" else "O"
            else:
                nxt = "S"
            self.send(c, req, "Data", ver=self.ver[c], grant="F" if p == "MESIF" else "S", acks=0)
            if s == "M" and p != "MOESI":
                self.send(c, DIR, "Data", ver=self.ver[c])
            self.state[c] = nxt
            # The directory learns the new sharing pattern from the forward.
            if nxt == "S":
                self.sharers.add(c)
                self.owner = -1
            if p == "MESIF":
                self.owner = req
            else:
                self.sharers.add(req)
        elif kind == "Fwd-GetM":
            self.counts["fromCache"] += 1
            self.counts["invalidations"] += 1
            self.send(c, pl["req"], "Data", ver=self.ver[c], grant="M", acks=None)
            self.state[c] = "I"
            self.ver[c] = None
        elif kind == "Inv":
            if self.state[c] != "I":
                self.counts["invalidations"] += 1
            self.state[c] = "I"
            self.ver[c] = None
            self.send(c, pl["req"], "Inv-Ack")
        elif kind == "Data":
            pd = self.pending
            pd["have_data"] = True
            if pl.get("acks") is not None:
                pd["acks_needed"] = pl["acks"]
            self.ver[c] = pl["ver"]
            if pd["op"] == "load":
                self.state[c] = pl["grant"]
        elif kind == "Ack-count":
            self.pending["acks_needed"] = pl["acks"]
        elif kind == "Inv-Ack":
            self.pending["acks"] += 1
        elif kind == "Put-Ack":
            pass

    def snapshot(self):
        return dict(
            state=list(self.state),
            version=list(self.ver),
            memory=self.mem,
            latest=self.latest,
            owner=self.owner,
            sharers=sorted(self.sharers),
            counts=dict(self.counts),
        )


def run(protocol, n, steps):
    sim = Sim(protocol, n)
    out = []
    for c, op in steps:
        before = len(sim.log)
        sim.op(c, op)
        # Messages as "from>to:kind" (-1 is the directory), sorted, since the
        # two implementations may send them in different orders.
        msgs = sorted(f"{a}>{b}:{k}" for a, b, k in sim.log[before:])
        if sim.pending and sim.pending["op"] == "store":
            assert sim.pending["acks"] == sim.pending["acks_needed"], "store completed without all acks"
        snap = sim.snapshot()
        out.append([msgs, "".join(snap["state"]), snap["version"], snap["memory"], snap["owner"], snap["sharers"]])
        sim.counts["messages"] = len(sim.log)
    return out, dict(sim.counts)


def main(path):
    rng = random.Random(20261207)
    cases = []
    for k in range(160):
        protocol = ["MSI", "MESI", "MOESI", "MESIF"][k % 4]
        n = 2 + (k // 4) % 3
        length = rng.randint(1, 12)
        ops = rng.choices(["load", "store", "evict"], weights=[5, 3, 2], k=length)
        steps = [(rng.randrange(n), o) for o in ops]
        per_step, counts = run(protocol, n, steps)
        cases.append(dict(protocol=protocol, cores=n, steps="".join(f"{c}{o[0]}" for c, o in steps), steps_expect=per_step, counts=counts))
    with open(path, "w") as f:
        json.dump(dict(generator="mesi_reference.py", format="steps: core digit + l/s/e; per step [msgs, states, versions, memory, owner, sharers]", cases=cases), f, separators=(",", ":"))
    print(f"wrote {len(cases)} cases to {path}")


if __name__ == "__main__":
    main(sys.argv[1])
