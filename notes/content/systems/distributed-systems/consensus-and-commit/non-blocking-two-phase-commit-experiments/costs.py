"""Counts the messages, message delays and forced writes of one failure-free
commit by listing every message.

as_drawn() places the machines as the note does: K by itself, and an acceptor
beside each of the first 2F + 1 databases. K asks for the votes, and a vote is
sent to `used` acceptors. Its message counts must equal the number of arrivals
in cuts.json, the data behind the second map.

run() uses the terms of Gray and Lamport (2006), figure 4, and is checked
against their formulas. Three-phase commit isn't in their table; it is counted
on the same terms. There, N databases, 2F + 1 acceptors. The first database to finish its work
tells the leader, and the leader asks the others. Votes go to F + 1 acceptors.
An acceptor bundles what it says about all N votes. Paxos Commit's leader runs
on the machine of an acceptor. A message inside one machine is free. The
decision's own arrival at a database is the last delay. "together": the leader
and the acceptors share the databases' machines, which needs N > F.
"faster": acceptors answer every database directly.

Run:  python3 costs.py
"""

import json
from pathlib import Path


def as_drawn(protocol, n, f=0, used=0):
    """(delays, messages, forced writes), from K's request until every
    database has heard the result."""
    dbs = range(n)
    rounds = [[("K", d) for d in dbs]]
    if protocol in ("2pc", "3pc"):
        for _ in range(2 if protocol == "3pc" else 1):
            rounds += [[(d, "K") for d in dbs], [("K", d) for d in dbs]]
        writes = n + 1  # each yes, and K's result
    else:
        assert f + 1 <= used <= 2 * f + 1 <= n
        acceptors = range(used)  # acceptor i is on database i's machine
        rounds.append([(d, a) for d in dbs for a in acceptors])
        if protocol == "faster":
            rounds.append([(a, d) for a in acceptors for d in dbs])
        else:
            rounds += [[(a, "K") for a in acceptors], [("K", d) for d in dbs]]
        writes = n + used  # each yes, and all votes in one write per acceptor
    return len(rounds), sum(a != b for r in rounds for a, b in r), writes


def run(protocol, n, f, together):
    dbs = [f"db{i}" for i in range(n)]
    faster = protocol == "faster"
    paxos = protocol == "paxos" or faster
    if paxos:
        acceptors = dbs[: f + 1] if together else [f"acc{i}" for i in range(f + 1)]
        leader = acceptors[0]
    else:
        leader = dbs[0] if together else "leader"
    sent = []  # (from, to, delay at which it arrives)
    t = 1
    if paxos:  # the first vote goes straight to the acceptors, the leader among them
        sent += [(dbs[0], a, t) for a in acceptors if a == leader]
        later = [(dbs[0], a) for a in acceptors if a != leader]
    else:
        sent.append((dbs[0], leader, t))
    t += 1
    sent += [(leader, d, t) for d in dbs[1:]]
    t += 1
    if paxos:
        sent += [(a, b, t) for a, b in later] + [(d, a, t) for d in dbs[1:] for a in acceptors]
    else:
        sent += [(d, leader, t) for d in dbs[1:]]
    if protocol == "3pc":
        t += 1
        sent += [(leader, d, t) for d in dbs]
        t += 1
        sent += [(d, leader, t) for d in dbs]
    t += 1
    if faster:
        sent += [(a, d, t) for a in acceptors for d in dbs]
    else:
        if paxos:
            sent += [(a, leader, t) for a in acceptors]
            t += 1
        sent += [(leader, d, t) for d in dbs]
    writes = n + (len(acceptors) if paxos else 1)
    return t, sum(a != b for a, b, _ in sent), writes


def main():
    for n in range(2, 9):
        for f in range(0, min(4, n)):
            assert run("2pc", n, f, False) == (4, 3 * n - 1, n + 1)
            assert run("2pc", n, f, True)[1] == 3 * n - 3
            assert run("paxos", n, f, False) == (5, (n + 1) * (f + 3) - 4, n + f + 1), (n, f)
            assert run("paxos", n, f, True)[1] == n * (f + 3) - 3
            assert run("faster", n, f, False) == (4, n * (2 * f + 3) - 1, n + f + 1)
            assert run("faster", n, f, True)[1] == (n - 1) * (2 * f + 3)
            assert run("3pc", n, f, False) == (6, 5 * n - 1, n + 1)
            assert run("3pc", n, f, True)[1] == 5 * n - 5
    for n in range(1, 12):
        assert as_drawn("2pc", n) == (3, 3 * n, n + 1)
        assert as_drawn("3pc", n) == (5, 5 * n, n + 1)
        for f in range((n + 1) // 2):
            assert as_drawn("paxos", n, f, 2 * f + 1) == (4, n * (2 * f + 3), n + 2 * f + 1)
            assert as_drawn("paxos", n, f, f + 1) == (4, n * (f + 3), n + f + 1)
            assert as_drawn("faster", n, f, f + 1) == (3, n + 2 * (n - 1) * (f + 1), n + f + 1)
    drawn = json.loads((Path(__file__).parent / "cuts.json").read_text())
    arrivals = {p: len(columns) - 1 for p, columns in drawn.items()}
    assert arrivals == {"2pc": as_drawn("2pc", 3)[1], "3pc": as_drawn("3pc", 3)[1], "paxos": as_drawn("paxos", 3, 1, 3)[1]}
    print("every formula agrees with the count, and the map has one column for each message\n")

    print(f"{'As drawn, N = 3, F = 1':34s}{'delays':>8s}{'messages':>10s}{'forced writes':>15s}")
    for name, args in (("2pc", ("2pc", 3)), ("3pc", ("3pc", 3)), ("paxos, votes to 3 acceptors", ("paxos", 3, 1, 3)),
                       ("paxos, votes to 2 acceptors", ("paxos", 3, 1, 2)), ("faster, votes to 2 acceptors", ("faster", 3, 1, 2))):
        t, m, w = as_drawn(*args)
        print(f"{name:34s}{t:8d}{m:10d}{w:15d}")
    print("\nOn Gray and Lamport's terms:")
    print(f"{'N = 3, F = 1':16s}{'delays':>8s}{'messages':>10s}{'together':>10s}{'forced writes':>15s}")
    for p in ("2pc", "3pc", "paxos", "faster"):
        t, m, w = run(p, 3, 1, False)
        print(f"{p:16s}{t:8d}{m:10d}{run(p, 3, 1, True)[1]:10d}{w:15d}")


if __name__ == "__main__":
    main()
