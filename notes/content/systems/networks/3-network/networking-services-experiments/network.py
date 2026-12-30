"""The figure's network, run hop by hop on the routers of routers.py.

    python3 network.py > figure_fixtures.json

Four routers and four hosts carry three conversations, once as datagrams and
once as circuits. Events: "off R2", "on R2", and "call", after which every
broken circuit that has a way is set up again. Datagram tables are what a
settled routing protocol leaves: fewest hops, ties to the lower number. A
restarted router begins with an empty table; routing fills the datagram one.
The page's model (TypeScript) is tested against what this prints.
"""
import json
import random
from itertools import product

from routers import CircuitRouter, DatagramRouter

LINKS = ["A R1", "B R1", "R1 R2", "R1 R3", "R2 R4", "R3 R4", "R4 C", "R4 D"]
NEAR = {}
for _a, _b in map(str.split, LINKS):
    NEAR.setdefault(_a, []).append(_b)
    NEAR.setdefault(_b, []).append(_a)
HOSTS = "ABCD"
ROUTERS = ["R1", "R2", "R3", "R4"]
FLOWS = ["AC", "BD", "AD"]
# The labels before anything fails; a later setup takes the lowest free one.
FIRST = {"AC": [3, 12, 5, 7], "BD": [3, 5, 12, 2], "AD": [4, 8, 3, 7]}


class Network:
    def __init__(self):
        self.on = set(ROUTERS)
        self.dg = {r: DatagramRouter() for r in ROUTERS}
        self.vc = {r: CircuitRouter() for r in ROUTERS}
        self.path = {}
        self.label = {}
        self.route()
        for f in FLOWS:
            self.set_up(f, FIRST[f])

    def far(self, target):
        """Hops to target from everywhere, by relaxing until nothing changes."""
        d = {target: 0}
        while True:
            new = {
                n: 1 + min(d[m] for m in NEAR[n] if m in d and (m in self.on or m == target))
                for n in NEAR
                if n not in d and (n in self.on or n in HOSTS)
                and any(m in d and (m in self.on or m == target) for m in NEAR[n])
            }
            if not new:
                return d
            d |= new

    def route(self):
        for r in ROUTERS:
            self.dg[r].table = {}
        for h in HOSTS:
            d = self.far(h)
            for r in self.on & d.keys():
                self.dg[r].table[h] = min((d[m], m) for m in NEAR[r] if m in d and (m in self.on or m == h))[1]

    def labels_on(self, a, b):
        return {self.label[f][i] for f, p in self.path.items() for i in range(len(p) - 1) if {p[i], p[i + 1]} == {a, b}}

    def set_up(self, f, labels=None):
        ways = [[f[0], "R1", r, "R4", f[1]] for r in ("R2", "R3") if {"R1", r, "R4"} <= self.on]
        if not ways:
            return
        way = min(ways, key=lambda w: (sum(w[2] in p for p in self.path.values()), w[2]))
        if not labels:
            labels = [min(set(range(1, 99)) - self.labels_on(a, b)) for a, b in zip(way, way[1:])]
        self.path[f], self.label[f] = way, labels
        for i, r in enumerate(way[1:-1]):
            self.vc[r].table[way[i], labels[i]] = way[i + 2], labels[i + 1]

    def tear_down(self, f):
        way, labels = self.path.pop(f), self.label.pop(f)
        for i, r in enumerate(way[1:-1]):
            self.vc[r].table.pop((way[i], labels[i]), None)

    def event(self, what):
        kind, _, r = what.partition(" ")
        if kind == "off":
            self.on.discard(r)
            self.vc[r] = CircuitRouter()
        elif kind == "on":
            self.on.add(r)
        else:
            broken = [f for f in FLOWS if not self.carries(self.vc, f)]
            for f in broken:
                if f in self.path:
                    self.tear_down(f)
            for f in broken:
                self.set_up(f)
        self.route()

    def carries(self, routers, f):
        packet = {"to": f[1], "label": self.label.get(f, [None])[0]}
        came, at = f[0], NEAR[f[0]][0]
        while at in self.on:
            try:
                to, packet = routers[at].forward(came, packet)
            except KeyError:
                return False
            came, at = at, to
        return at == f[1]

    def state(self):
        return {
            "datagrams": {f: self.carries(self.dg, f) for f in FLOWS},
            "circuits": {f: self.carries(self.vc, f) for f in FLOWS},
            "dg": {r: dict(sorted(self.dg[r].table.items())) for r in ROUTERS},
            "vc": {r: sorted([a, i, b, j] for (a, i), (b, j) in self.vc[r].table.items()) for r in ROUTERS},
        }


def play(script):
    net = Network()
    for e in script:
        net.event(e)
    return net.state()


def main():
    moves = [f"{k} {r}" for r in ROUTERS for k in ("off", "on")] + ["call"]
    scripts = [s for n in range(3) for s in product(moves, repeat=n)]
    rng = random.Random(1)
    scripts += [tuple(rng.choices(moves, k=8)) for _ in range(150)]
    print(json.dumps([{"script": ", ".join(s), **play(s)} for s in scripts], separators=(",", ":")))


if __name__ == "__main__":
    main()
