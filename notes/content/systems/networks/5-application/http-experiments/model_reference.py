"""Independent reference for the http-waterfall figure's page-load model.

The figure's model.ts keeps a queue of byte chunks per connection; this
version keeps every connection's response stream as byte offsets instead, and
finds which responses start or end in a segment by comparing offsets. Both
implement the same assumptions (see model.ts): one FIFO downstream link of
rate R, one-way delay RTT/2 each way, initial window 10 segments, +1 segment
per ACK, one ACK per segment, zero processing time, no loss.

    python3 model_reference.py > ../../../../../quartz-site/plugins/mdx/test/http-waterfall.fixture.json
"""

import heapq
import itertools
import json
import math

MSS, HEADER, SYNACK, IW = 1448, 52, 60, 10
H1_HEAD, H2_HEAD, H2_FRAME, H2_FRAME_HEAD = 167, 49, 16384, 9


class Sim:
    def __init__(self, rtt_ms, rate_mbit):
        self.d = rtt_ms / 2
        self.ms_per_byte = 8e-3 / rate_mbit
        self.link_free = 0.0
        self.now = 0.0
        self.heap = []
        self.tie = itertools.count()

    def later(self, t, fn):
        heapq.heappush(self.heap, (t, next(self.tie), fn))

    def run(self):
        while self.heap:
            self.now, _, fn = heapq.heappop(self.heap)
            fn()

    def wire(self, nbytes):
        start = max(self.now, self.link_free)
        self.link_free = start + nbytes * self.ms_per_byte
        return self.link_free + self.d


class Stream:
    """One connection's server-to-client byte stream."""

    def __init__(self, sim, cid, on_first, on_last):
        self.sim, self.id = sim, cid
        self.cwnd, self.out = IW, 0
        self.sent = 0  # bytes handed to the link
        self.total = 0  # bytes queued so far
        self.starts = []  # (offset of a response's first byte, obj)
        self.ends = []  # (offset just past a response's last byte, obj)
        self.on_first, self.on_last = on_first, on_last

    def append(self, nbytes):
        lo = self.total
        self.total += nbytes
        return lo, self.total

    def pump(self):
        sim = self.sim
        while self.out < self.cwnd and self.sent < self.total:
            lo, hi = self.sent, min(self.sent + MSS, self.total)
            self.sent = hi
            self.out += 1
            t = sim.wire(hi - lo + HEADER)
            sim.later(t, lambda lo=lo, hi=hi: self.arrive(lo, hi))

    def arrive(self, lo, hi):
        sim = self.sim
        for off, obj in self.starts:
            if lo <= off < hi:
                self.on_first(obj, sim.now)
        for off, obj in self.ends:
            if lo < off <= hi:
                self.on_last(obj, sim.now, self)
        sim.later(sim.now + sim.d, self.ack)

    def ack(self):
        self.out -= 1
        self.cwnd += 1
        self.pump()


def page_load(proto, k, rtt_ms, rate_mbit, objects, size):
    sim = Sim(rtt_ms, rate_mbit)
    rec = {}
    nconn = [0]
    done_cb = {}

    def on_first(obj, t):
        rec[obj]["first"] = t

    def on_last(obj, t, stream):
        rec[obj]["end"] = t
        done_cb.pop(obj)(stream)

    def open_conn(obj, then):
        nconn[0] += 1
        s = Stream(sim, nconn[0], on_first, on_last)
        t_open = sim.now

        def synack_arrives():
            rec[obj]["open"], rec[obj]["connected"] = t_open, sim.now
            then(s)

        sim.later(sim.now + sim.d, lambda: sim.later(sim.wire(SYNACK), synack_arrives))

    def h1_request(s, obj, after):
        rec[obj]["conn"], rec[obj]["req"] = s.id, sim.now
        done_cb[obj] = after

        def at_server():
            lo, hi = s.append(size + H1_HEAD)
            s.starts.append((lo, obj))
            s.ends.append((hi, obj))
            s.pump()

        sim.later(sim.now + sim.d, at_server)

    def h2_respond(s, objs):
        for o in objs:
            lo, _ = s.append(H2_HEAD)
            s.starts.append((lo, o))
        remaining = {o: size for o in objs}
        while remaining:
            for o in objs:
                if o not in remaining:
                    continue
                take = min(H2_FRAME, remaining[o])
                _, hi = s.append(take + H2_FRAME_HEAD)
                remaining[o] -= take
                if remaining[o] == 0:
                    del remaining[o]
                    s.ends.append((hi, o))
        s.pump()

    rec[-1] = {"open": None, "connected": None, "queued": 0.0}
    if proto == "h2":
        def html_conn(s):
            rec[-1]["conn"], rec[-1]["req"] = s.id, sim.now

            def html_done(_s):
                t = sim.now
                for o in range(objects):
                    rec[o] = {"open": None, "connected": None, "queued": t, "conn": s.id, "req": t}
                    done_cb[o] = lambda _s: None
                sim.later(t + sim.d, lambda: h2_respond(s, list(range(objects))))

            done_cb[-1] = html_done
            sim.later(sim.now + sim.d, lambda: h2_respond(s, [-1]))

        open_conn(-1, html_conn)
    else:
        persistent = proto == "h11"
        todo = list(range(objects))

        def html_done(s0):
            t = sim.now

            def next_object(stream):
                if not todo:
                    return
                o = todo.pop(0)
                rec[o] = {"open": None, "connected": None, "queued": t}
                cont = lambda st: next_object(st if persistent else None)
                if stream is not None:
                    h1_request(stream, o, cont)
                else:
                    open_conn(o, lambda st: h1_request(st, o, cont))

            for w in range(max(1, k)):
                next_object(s0 if (w == 0 and persistent) else None)

        open_conn(-1, lambda s: h1_request(s, -1, html_done))
    sim.run()
    plt = max(r["end"] for r in rec.values())
    return {"plt": plt, "conns": nconn[0], "recs": {o: r for o, r in rec.items()}}


def ideal_check():
    """Closed forms with an infinitely fast link and objects that fit one window."""
    for n in (1, 5, 11, 30):
        for proto, k, want in [("h10", 1, 2 + 2 * n), ("h11", 1, 2 + n), ("h2", 1, 3),
                               ("h10", 6, 2 + 2 * math.ceil(n / 6))]:
            if proto == "h2" and n * (1000 + H2_FRAME_HEAD + H2_HEAD) > IW * MSS:
                continue  # the multiplexed responses no longer fit one window
            got = page_load(proto, k, 100, 1e9, n, 1000)["plt"]
            assert abs(got - 100 * want) < 1e-6, (proto, k, n, got)


def main():
    ideal_check()
    cases = []
    for proto, k in [("h10", 1), ("h10", 6), ("h11", 1), ("h11", 6), ("h11", 3), ("h2", 1)]:
        for rtt in (10, 50, 100):
            for rate in (10, 100):
                for objects, size in [(30, 20480), (8, 60000), (12, 1000)]:
                    r = page_load(proto, k, rtt, rate, objects, size)
                    cases.append({"proto": proto, "k": k, "rtt": rtt, "rate": rate, "objects": objects, "size": size,
                                  "plt": round(r["plt"], 9), "conns": r["conns"],
                                  "end": [round(r["recs"][o]["end"], 6) for o in range(-1, objects)],
                                  "first": [round(r["recs"][o]["first"], 6) for o in range(-1, objects)]})
    print(json.dumps(cases))


if __name__ == "__main__":
    main()
