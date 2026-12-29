"""Counts the messages, message delays and forced writes of one failure-free
commit by listing every message, and checks the totals against the formulas of
Gray and Lamport (2006), figure 4. Three-phase commit isn't in their table; it
is counted here on the same terms.

Terms: N databases, 2F + 1 acceptors. The first database to finish its work
tells the leader, and the leader asks the others. Votes go to F + 1 acceptors.
An acceptor bundles what it says about all N votes. Paxos Commit's leader runs
on the machine of an acceptor. A message inside one machine is free. The
decision's own arrival at a database is the last delay. "together": the leader
and the acceptors share the databases' machines, which needs N > F.
"faster": acceptors answer every database directly.

Run:  python3 costs.py
"""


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
    print("every formula agrees with the count for 2 to 8 databases and F up to 3\n")
    print(f"{'N = 3, F = 1':16s}{'delays':>8s}{'messages':>10s}{'together':>10s}{'forced writes':>15s}")
    for p in ("2pc", "3pc", "paxos", "faster"):
        t, m, w = run(p, 3, 1, False)
        print(f"{p:16s}{t:8d}{m:10d}{run(p, 3, 1, True)[1]:10d}{w:15d}")


if __name__ == "__main__":
    main()
