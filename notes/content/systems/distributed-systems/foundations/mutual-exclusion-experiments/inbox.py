"""What reaches machine B in one run of lamport.py, and when it lets B write.

  python3 inbox.py        writes inbox.json

A, B and C ask, D doesn't. Every link but the ones into B delivers at once, so
A is soon writing while B's own mail waits. The messages on the links into B
are what the figure shows. `states` answers, for every number of messages
taken from each link, what B's line holds and whether B may write.
"""
import itertools
import json
import os

from lamport import Lamport

HERE = os.path.dirname(os.path.abspath(__file__))
NAMES = "ABCD"


def world():
    links = {(a, b): [] for a in NAMES for b in NAMES if a != b}
    m = {}
    for n in NAMES:
        m[n] = Lamport(n, [x for x in NAMES if x != n], lambda to, kind, s, n=n: links[n, to].append([kind, s]))
    for n, clock in zip(NAMES, (2, 3, 5, 0)):
        m[n].clock = clock  # what each had seen before
    for n in "ABC":
        m[n].request()
    return m, links


def settle(m, links):
    """Delivers everything that isn't on its way to B."""
    while True:
        busy = [k for k in links if links[k] and k[1] != "B"]
        if not busy:
            return
        for a, b in busy:
            m[b].receive(a, *links[a, b].pop(0))


def main():
    m, links = world()
    settle(m, links)
    assert m["A"].may_write() and not m["C"].may_write()
    before = {n: list(links[n, "B"]) for n in "ACD"}
    m["A"].release()
    settle(m, links)
    mail = {n: links[n, "B"] for n in "ACD"}
    states = {}
    for took in itertools.product(*(range(len(mail[n]) + 1) for n in "ACD")):
        b = world()[0]["B"]
        b.send = lambda *x: None
        for n, k in zip("ACD", took):
            for kind, stamp in mail[n][:k]:
                b.receive(n, kind, stamp)
        states["".join(map(str, took))] = {"line": sorted([s, x] for x, s in b.line.items()), "may": b.may_write()}
    out = {"asked": m["B"].line["B"], "mail": mail, "beforeRelease": {n: len(v) for n, v in before.items()}, "states": states}
    with open(os.path.join(HERE, "inbox.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print(mail, out["beforeRelease"], [k for k, v in states.items() if v["may"]])


if __name__ == "__main__":
    main()
