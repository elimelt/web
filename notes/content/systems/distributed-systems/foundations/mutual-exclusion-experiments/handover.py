"""Why most handovers in the recorded Maekawa runs took one trip and not two.

  python3 handover.py        prints one line per setting

Replays the Maekawa class of dme_bench.py with the delays of the recorded runs
(20 to 25 ms a message, writes of 2 ms) in simulated time, and splits the gaps
between one write and the next by whether one of the two writers is itself on
the other's list. No clock is read.
"""
import heapq
import random
import statistics

import dme_bench


def run(n, spread, seed, each=4):
    rng = random.Random(seed)
    heap, state, last, spans = [], [0, 0.0], {}, []
    asked, left = {}, [each] * n

    def push(t, *what):
        state[0] += 1
        heapq.heappush(heap, (t, state[0], *what))

    class Net:
        def __init__(self, me):
            self.me = me

        def send(self, to, msg):
            t = max(state[1] + 20 + rng.uniform(0, 5), last.get((self.me, to), 0))
            last[self.me, to] = t
            push(t, "deliver", self.me, to, msg)

        def granted(self):
            spans.append((asked[self.me], state[1], state[1] + 2, self.me))
            push(state[1] + 2, "leave", self.me, 0, 0)

    nodes = [dme_bench.Maekawa(Net(i), i, n) for i in range(n)]
    for i in range(n):
        push(rng.uniform(0, spread), "ask", i, 0, 0)
    while heap:
        t, _, what, a, b, msg = heapq.heappop(heap)
        state[1] = t
        if what == "deliver":
            nodes[b].on_msg(a, msg)
        elif what == "ask":
            asked[a] = t
            left[a] -= 1
            nodes[a].request()
        else:
            nodes[a].release()
            if left[a]:
                push(t, "ask", a, 0, 0)
    assert len(spans) == n * each
    out = {True: [], False: []}
    for x, y in zip(spans, spans[1:]):
        if y[0] < x[2]:  # the next writer was already waiting
            on = y[3] in dme_bench.quorum(x[3], n) or x[3] in dme_bench.quorum(y[3], n)
            out[on].append((y[1] - x[2]) / 22.5)
    return out


if __name__ == "__main__":
    for n in (7, 13, 31):
        for spread in (20, 1000):
            runs = [run(n, spread, s) for s in (1, 2, 3)]
            own, third = ([g for r in runs for g in r[k]] for k in (True, False))
            print(f"{n} machines, first requests over {spread} ms: {len(own)} handovers between machines on each other's lists take {statistics.median(own):.2f} trips, {len(third)} others {statistics.median(third):.2f}")
