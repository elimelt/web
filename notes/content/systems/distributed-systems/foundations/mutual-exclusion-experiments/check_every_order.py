"""Drives the two printed algorithms through every order of events.

  python3 check_every_order.py        writes check_every_order.json

Three machines; an event is a machine asking, a message arriving, or a writer
leaving. The search visits every reachable state once and checks that no two
machines write together, that a run can only end with every request served, and
that every complete run used the same number of messages. Each algorithm runs
twice: on links that keep messages in order and on links where a later message
may arrive first. No clock is read, so the result is the same on any machine.
"""
import hashlib
import json
import os
import sys

from lamport import Lamport
from ricart_agrawala import RicartAgrawala

HERE = os.path.dirname(os.path.abspath(__file__))


class World:
    def __init__(self, algo, wants):
        self.names = sorted(wants)
        self.wants = dict(wants)
        self.state = dict.fromkeys(self.names, "idle")
        self.links = {(a, b): [] for a in self.names for b in self.names if a != b}
        self.sent = 0
        self.m = {n: algo(n, [x for x in self.names if x != n], None) for n in self.names}

    def key(self):
        """All that decides what can happen next, as one hashable value."""
        parts = []
        for m in self.m.values():
            for k, v in vars(m).items():
                if k not in ("send", "me", "others"):
                    parts.append(tuple(sorted(v.items())) if isinstance(v, dict) else tuple(sorted(v)) if isinstance(v, (set, list)) else v)
        # Hashing keeps a million states small; a clash of 128 bits is not a worry.
        text = repr((parts, tuple(self.state.values()), tuple(self.wants.values()), tuple(map(tuple, self.links.values())), self.sent))
        return hashlib.blake2b(text.encode(), digest_size=16).digest()

    def copy(self):
        w = object.__new__(World)
        w.names, w.sent = self.names, self.sent
        w.wants, w.state = dict(self.wants), dict(self.state)
        w.links = {k: list(v) for k, v in self.links.items()}
        w.m = {}
        for n, m in self.m.items():
            x = w.m[n] = object.__new__(type(m))
            x.__dict__ = {k: v.copy() if isinstance(v, (dict, set, list)) else v for k, v in vars(m).items()}
            x.send = lambda to, kind, stamp, n=n: w.put(n, to, kind, stamp)
        return w

    def events(self, ordered):
        out = [("ask", n) for n in self.names if self.state[n] == "idle" and self.wants[n]]
        out += [("leave", n) for n in self.names if self.state[n] == "writing"]
        for link, q in self.links.items():
            out += [("arrive", link, i) for i in range(min(len(q), 1) if ordered else len(q))]
        return out

    def after(self, e):
        w = self.copy()
        if e[0] == "ask":
            w.state[e[1]] = "waiting"
            w.wants[e[1]] -= 1
            w.m[e[1]].request()
        elif e[0] == "leave":
            w.state[e[1]] = "idle"
            w.m[e[1]].release()
        else:
            sender, to = e[1]
            w.m[to].receive(sender, *w.links[e[1]].pop(e[2]))
        for n in w.names:
            if w.state[n] == "waiting" and w.m[n].may_write():
                w.state[n] = "writing"
        return w

    def put(self, n, to, kind, stamp):
        self.sent += 1
        self.links[n, to].append((kind, stamp))


def search(algo, wants, ordered):
    start = World(algo, wants)
    seen, todo = {start.key()}, [start]
    r = {"states": 0, "two_writing": 0, "stuck": 0, "broken": 0, "messages": set()}
    while todo:
        w = todo.pop()
        r["states"] += 1
        if list(w.state.values()).count("writing") > 1:
            r["two_writing"] += 1
            break  # one is enough
        events = w.events(ordered)
        if not events:
            if set(w.state.values()) == {"idle"} and not any(w.wants.values()):
                r["messages"].add(w.sent)
            else:
                r["stuck"] += 1
        for e in events:
            try:
                x = w.after(e)
            except KeyError:  # a release that overtook its request
                r["broken"] += 1
                continue
            k = x.key()
            if k not in seen:
                seen.add(k)
                todo.append(x)
    r["messages"] = sorted(r["messages"])
    return r


def main():
    out = {}
    for algo in (Lamport, RicartAgrawala):
        for wants in ({"A": 1, "B": 1, "C": 1}, {"A": 2, "B": 1, "C": 0}):
            for ordered in (True, False):
                name = f"{algo.__name__} {''.join(k * v for k, v in wants.items())} {'in order' if ordered else 'any order'}"
                out[name] = search(algo, wants, ordered)
                print(name, out[name], file=sys.stderr, flush=True)
    for name, r in out.items():
        per = 6 if name.startswith("Lamport") else 4
        if name.startswith("Ricart") or name.endswith("in order"):
            entries = len(name.split()[1])
            assert (r["two_writing"], r["stuck"], r["broken"], r["messages"]) == (0, 0, 0, [per * entries]), name
        else:
            assert r["two_writing"] > 0, name
    with open(os.path.join(HERE, "check_every_order.json"), "w") as f:
        json.dump(out, f, indent=1)


if __name__ == "__main__":
    main()
