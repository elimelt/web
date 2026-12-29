"""Three requesters, nine voters in a square, every order of arrival.

  python3 arrivals.py        writes arrivals.json

Machine i asks its row and its column. Machines 0 (A), 4 (B) and 8 (C) ask at
once, stamped in that order. Six voters are asked by two of them, so there are
2^6 = 64 ways to decide who reached each of those voters first. Each way is
replayed through the Maekawa class of dme_bench.py (the one that ran as real
processes), first with plain voting and then with votes that can be taken
back. `told` holds, for each machine that gave votes back, the voters that had
told it that it is behind. The first request reaches a voter after 1 time unit, the second after
1.5, every other message takes 1, and writing takes 1.

Then 20,000 replays with random delays check that taking votes back always
lets all three write, one at a time, whatever the timing.
"""
import heapq
import json
import os
import random

import dme_bench

HERE = os.path.dirname(os.path.abspath(__file__))
ASK = {0: "A", 4: "B", 8: "C"}


def square(i, n=9):
    return sorted({i // 3 * 3 + c for c in range(3)} | {r * 3 + i % 3 for r in range(3)})


dme_bench.quorum = square
SHARED = [(v, [r for r in ASK if v in square(r)]) for v in range(9) if v not in ASK]


def replay(basic, delay, hold=1.0):
    heap, state, kinds, spans, last, back = [], {"t": 0.0, "n": 0}, {}, [], {}, []

    def push(t, *what):
        state["n"] += 1
        heapq.heappush(heap, (t, state["n"], *what))

    class Net:
        def __init__(self, me):
            self.me = me

        def send(self, to, msg):
            if msg["k"] == "relinquish":
                told = [v for v, x in nodes[self.me].status.items() if x == "failed"]
                assert told or "relinquished" in nodes[self.me].status.values(), "gave a vote back without knowing that it is behind"
                back.append((to, ASK[self.me], sorted(told)))
            kinds[msg["k"]] = kinds.get(msg["k"], 0) + 1
            t = max(state["t"] + delay(self.me, to, msg["k"]), last.get((self.me, to), 0))
            last[self.me, to] = t  # a link keeps its order
            push(t, "deliver", self.me, to, msg)

        def granted(self):
            spans.append((state["t"], state["t"] + hold, ASK[self.me]))
            push(state["t"] + hold, "leave", self.me, None, None)

    nodes = [dme_bench.Maekawa(Net(i), i, 9, basic=basic) for i in range(9)]
    for i in ASK:
        nodes[i].clock = list(ASK).index(i)  # stamps 1, 2, 3
        nodes[i].request()
    while heap:
        t, _, what, a, b, msg = heapq.heappop(heap)
        state["t"] = t
        if what == "deliver":
            nodes[b].on_msg(a, msg)
        else:
            nodes[a].release()
    assert all(x[1] <= y[0] for x, y in zip(spans, spans[1:])), "two wrote together"
    return "".join(s[2] for s in spans), kinds, sorted(back)


def main():
    rows = []
    for bits in range(64):
        first = {v: rs[bits >> i & 1] for i, (v, rs) in enumerate(SHARED)}
        delay = lambda a, b, k: 1.5 if k == "req" and first.get(b, a) != a else 1.0  # noqa: E731
        plain, _, _ = replay(True, delay)
        full, kinds, back = replay(False, delay)
        rows.append({"first": "".join(ASK[first[v]] for v, _ in SHARED), "plain": plain, "full": full, "messages": sum(kinds.values()), "back": [v for v, _, _ in back], "told": {n: t for _, n, t in back}})
    rng = random.Random(1985)
    for _ in range(20_000):
        full, _, _ = replay(False, lambda a, b, k: rng.uniform(0.1, 4), rng.uniform(0.1, 3))
        assert sorted(full) == ["A", "B", "C"], "someone never wrote"
    out = {"voters": [v for v, _ in SHARED], "rows": rows}
    with open(os.path.join(HERE, "arrivals.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"))
    done = [len(r["plain"]) for r in rows]
    print("plain voting: all three write in", done.count(3), "of 64, one in", done.count(1), ", none in", done.count(0))
    print("with take-back: messages", min(r["messages"] for r in rows), "to", max(r["messages"] for r in rows), "orders", sorted({r["full"] for r in rows}))


if __name__ == "__main__":
    main()
