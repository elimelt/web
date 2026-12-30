"""Checks paxos.py, the listing in the note, two ways.

1. Every order of messages. Three servers, three ballots (1 wants Ada, 2 Bo,
   3 Cleo). Requests and replies are kept in a set that only grows, so each can
   arrive at any time, more than once, or never. The server steps are the real
   Server.prepare and Server.accept, and the value is the real pick(). A ballot
   uses the promises of any two servers. The search visits every reachable
   state, checks that no two buyers have a majority, and collects the vote
   tables (who accepted what in which ballot).
2. run_ballot itself, three at a time in threads that a seeded scheduler
   switches at every message, some messages lost.

   python3 check_paxos.py                writes vote-tables.json, prints a summary
"""
import json
import random
import threading
from collections import deque
from itertools import combinations
from pathlib import Path

import paxos

WANTS = {1: "Ada", 2: "Bo", 3: "Cleo"}
SERVERS = range(3)
MAJORITIES = [(0, 1), (0, 2), (1, 2)]


def step(state, method, *args):
    """Runs a real Server method on a (promised, accepted) pair."""
    s = paxos.Server()
    s.promised, s.accepted = state
    reply = getattr(s, method)(*args)
    return (s.promised, s.accepted), reply


def buyers(votes):
    """votes: set of (ballot, server, value). Who has a majority in a ballot?"""
    count = {}
    for b, s, v in votes:
        count.setdefault((b, v), set()).add(s)
    return {v for (b, v), who in count.items() if len(who) >= 2}


def search():
    first = (((0, (0, None)),) * 3, frozenset(), frozenset(), frozenset())
    seen, todo, tables = {first}, deque([first]), set()
    while todo:
        servers, promises, offers, votes = todo.popleft()
        tables.add(votes)
        assert len(buyers(votes)) < 2, votes
        nexts = []
        for s in SERVERS:
            for b in WANTS:  # a prepare holds nothing but its number: any may arrive at any time
                state, reply = step(servers[s], "prepare", b)
                if reply is not None:
                    new = servers[:s] + (state,) + servers[s + 1:]
                    nexts.append((new, promises | {(b, s, reply)}, offers, votes))
            for b, v in offers:
                state, reply = step(servers[s], "accept", b, v)
                if reply:
                    new = servers[:s] + (state,) + servers[s + 1:]
                    nexts.append((new, promises, offers, votes | {(b, s, v)}))
        offered = {b for b, _ in offers}
        for b in WANTS:
            if b in offered:
                continue
            got = {s: r for (b2, s, r) in promises if b2 == b}
            for pair in MAJORITIES:
                if all(s in got for s in pair):
                    v = paxos.pick([got[s] for s in pair], WANTS[b])
                    nexts.append((servers, promises, offers | {(b, v)}, votes))
        for n in nexts:
            if n not in seen:
                seen.add(n)
                todo.append(n)
    return len(seen), tables


def interleave(seed, loss=0.15):
    """Three run_ballot calls in threads, one message at a time, in a seeded order."""
    rng = random.Random(seed)
    servers = [paxos.Server() for _ in SERVERS]
    votes, waiting, cond, running = set(), {}, threading.Condition(), [len(WANTS)]

    class Remote:
        def __init__(self, me, s):
            self.me, self.s = me, s

        def call(self, method, *args):
            with cond:
                waiting[self.me] = False
                cond.notify_all()
                cond.wait_for(lambda: waiting[self.me])
                del waiting[self.me]
            fate = rng.random()
            if fate < loss:
                return None  # the request is lost
            reply = getattr(servers[self.s], method)(*args)
            if method == "accept" and reply:
                votes.add((args[0], self.s, args[1]))
            return None if fate < 2 * loss else reply  # or the reply is

        def prepare(self, *args):
            return self.call("prepare", *args)

        def accept(self, *args):
            return self.call("accept", *args)

    results = {}

    def work(b):
        results[b] = paxos.run_ballot(b, WANTS[b], [Remote(b, s) for s in SERVERS])
        with cond:
            running[0] -= 1
            cond.notify_all()

    threads = [threading.Thread(target=work, args=(b,)) for b in WANTS]
    for t in threads:
        t.start()
    while True:
        with cond:
            cond.wait_for(lambda: len(waiting) == running[0] and not any(waiting.values()))
            if not running[0]:
                break
            waiting[rng.choice(sorted(waiting))] = True
            cond.notify_all()
    for t in threads:
        t.join()
    sold = buyers(votes)
    assert len(sold) < 2, (seed, votes)
    returned = {v for v in results.values() if v}
    assert returned <= sold, (seed, results, votes)
    return len(returned) > 0


if __name__ == "__main__":
    states, tables = search()
    rows = sorted("".join(sorted(f"{b}{s + 1}{v[0]}" for b, s, v in t)) for t in tables)
    sold = [t for t in tables if buyers(t)]
    out = {"states": states, "tables": rows}
    Path(__file__).with_name("vote-tables.json").write_text(json.dumps(out) + "\n")
    print(f"messages in any order: {states} states, {len(tables)} vote tables, {len(sold)} with a sale, 0 with two buyers")
    runs = 5000
    done = sum(interleave(seed) for seed in range(runs))
    print(f"run_ballot in threads: {runs} schedules, {done} report a sale, 0 with two buyers")
