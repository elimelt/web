"""Checks tree.py: on random LANs against stp_ref.py, on the note's LAN against Linux.

    python3 test_tree.py
"""

import json
import random

import stp_ref
from lan import CABLES, SWITCHES
from tree import choose


def settle(ids, cables):
    """Switches repeat what they conclude until nobody changes their mind.

    ids: {switch: ID}. cables: [((switch, port), (switch, port), cost)].
    Returns {switch: (root, distance, roles)}.
    """
    far = {a: b for a, b, _ in cables} | {b: a for a, b, _ in cables}
    cost = {s: {} for s in ids}
    for (s, p), (t, q), c in cables:
        cost[s][p] = cost[t][q] = c
    heard = {s: {} for s in ids}
    while True:
        result = {s: choose(ids[s], heard[s], cost[s]) for s in ids}
        new = {s: {} for s in ids}
        for (s, p), (t, q) in far.items():
            root, distance, role = result[t]
            if role[q] == "designated":  # the only ports a switch speaks on
                new[s][p] = root, distance, ids[t], q
        if new == heard:
            return result
        heard = new


def test_random():
    rng = random.Random(3)
    for _ in range(400):
        switches, links, hosts, _, _ = stp_ref.random_case(rng)
        ref = stp_ref.Lan(switches, links, [])
        ref.start()
        while (n := ref.next_time()) is not None and n <= 90000:
            ref.fire(n)
        ids = dict(switches)
        cables = [((a.bridge.name, a.no), (b.bridge.name, b.no), a.cost) for a, b in ref.links]
        got = settle(ids, cables)
        for b in ref.bridges:
            root, distance, role = got[b.name]
            assert (root, distance) == (b.root, b.cost), b.name
            for p in b.ports:
                want = "root port" if p is b.root_port else "blocked" if p.state == stp_ref.BLK else "designated"
                assert role[p.no] == want, (b.name, p.no, role[p.no], want)


def test_linux():
    """The roles tree.py gives match the port states every recorded run ended in."""
    runs = [json.loads(x) for x in open("stp.jsonl")]
    for r in runs:
        verb, name = r["what"].split()
        up = [c for c in CABLES if not (verb == "cut" and c == name)]
        got = settle(SWITCHES, [(*CABLES[c], 1) for c in up])
        last = {k[5:]: v for k, v in r["before"].items() if k.startswith("port") and k[5:] in [f"{s}p{n}" for c in up for s, n in CABLES[c]]}
        for _, kind, port, value in r["log"]:
            if kind == "port":
                last[port] = value
        for sw, (_, _, role) in got.items():
            for n, what in role.items():
                if s := last.get(f"{sw}p{n}"):
                    assert s == ("blocking" if what == "blocked" else "forwarding"), (r["what"], sw, n, s, what)
    return len(runs)


if __name__ == "__main__":
    test_random()
    print("400 random LANs agree with stp_ref.py;", test_linux(), "Linux runs agree with tree.py")
