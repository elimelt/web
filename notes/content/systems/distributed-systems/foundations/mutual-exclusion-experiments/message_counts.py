"""Messages per write when 25 machines ask six voters each.

  python3 message_counts.py        prints one line per setting

Replays the Maekawa class of dme_bench.py in simulated time, with the list of
six that the first figure of the note calls `six`. One machine alone; then all
25 asking again and again, a message taking 20 to 25 ms as in the recorded
runs; then 1,500 random runs in which earlier requests travel slowest, which
forces the most votes to be taken back, for 25 machines and for the 31 of the
recorded runs. No clock is read.
"""
import heapq
import random
import statistics

import dme_bench

SIX = [(0, 0), (0, 1), (0, 2), (1, 0), (2, 1), (3, 3)]
recorded = dme_bench.quorum


def quorum(i, n):
    if n != 25:
        return recorded(i, n)
    return sorted((i // 5 + r) % 5 * 5 + (i % 5 + c) % 5 for r, c in SIX)


dme_bench.quorum = quorum


def run(n, asking, each, delay, hold):
    heap, state, last = [], {"t": 0.0, "n": 0, "sent": 0}, {}
    left, spans = {i: each for i in asking}, []

    def push(t, *what):
        state["n"] += 1
        heapq.heappush(heap, (t, state["n"], *what))

    class Net:
        def __init__(self, me):
            self.me = me

        def send(self, to, msg):
            state["sent"] += 1
            t = max(state["t"] + delay(self.me, msg["k"]), last.get((self.me, to), 0))
            last[self.me, to] = t  # a link keeps its order
            push(t, "deliver", self.me, to, msg)

        def granted(self):
            spans.append((state["t"], state["t"] + hold))
            push(state["t"] + hold, "leave", self.me, 0, 0)

    nodes = [dme_bench.Maekawa(Net(i), i, n) for i in range(n)]
    for i in asking:
        push(0, "ask", i, 0, 0)
    while heap:
        t, _, what, a, b, msg = heapq.heappop(heap)
        state["t"] = t
        if what == "deliver":
            nodes[b].on_msg(a, msg)
        elif what == "ask":
            left[a] -= 1
            nodes[a].request()
        else:
            nodes[a].release()
            if left[a]:
                push(t, "ask", a, 0, 0)
    assert len(spans) == len(asking) * each, "someone never wrote"
    assert all(x[1] <= y[0] for x, y in zip(spans, spans[1:])), "two wrote together"
    return state["sent"] / len(spans)


def main():
    rng = random.Random(1985)
    even = lambda me, kind: rng.uniform(20, 25)  # noqa: E731
    lists = [set(quorum(i, 25)) for i in range(25)]
    assert all(a & b for a in lists for b in lists)
    alone = {run(25, [i], 1, even, 2) for i in range(25)}
    assert alone == {15.0}
    busy = [run(25, range(25), 4, even, 2) for _ in range(20)]
    print(f"25 machines, one asking: 15; all asking, 20 runs: median {statistics.median(busy):.1f}, {min(busy):.1f} to {max(busy):.1f}")
    for n in (25, 31):
        slow = lambda me, kind: (n - me) * 3 + rng.uniform(0, 0.5) if kind == "req" else rng.uniform(0.5, 1)  # noqa: E731,B023
        worst = [run(n, range(n), 1, slow, rng.choice([0.1, 2, 40])) for _ in range(1500)]
        print(f"{n} machines, earlier requests slowest, 1500 runs: at most {max(worst):.2f}, {sum(w > 25 for w in worst)} above 25")


if __name__ == "__main__":
    main()
