"""A receiver that hands bytes over in order, one ordered line at a time.

The QUIC note prints the class. TCP and QUIC differ only in line_of, which says
where a piece of data belongs: a line, and a place in it.

    python3 receiver.py            # checks it, on the figure's losses too
    python3 receiver.py --fixture  # writes what the figure's test compares with
"""

from collections import defaultdict


class Receiver:
    def __init__(self, line_of):
        self.line_of = line_of
        # for each line, the next byte to hand over
        self.due = defaultdict(int)
        # for each line, the bytes that came too soon
        self.early = defaultdict(dict)

    def arrive(self, piece):
        line, start = self.line_of(piece)
        due, early = self.due[line], self.early[line]
        for at, byte in enumerate(piece.data, start):
            if at >= due:
                early[at] = byte
        ready = bytearray()
        while due in early:
            ready.append(early.pop(due))
            due += 1
        self.due[line] = due
        return line, bytes(ready)


def tcp(piece):
    return "the connection", piece.seq


def quic(piece):
    return piece.stream, piece.offset


# ---------- checks ----------

if __name__ == "__main__":
    import json
    import os
    import random
    import sys
    from types import SimpleNamespace as Piece

    from model_reference import simulate

    STREAMS, EACH, SIZE = 6, 8, 12

    def wire(order):
        """The figure's 48 packets in sending order, as pieces with both addresses."""
        at = [(k, s) for k in range(EACH) for s in range(STREAMS)] if order == "mixed" else [(k, s) for s in range(STREAMS) for k in range(EACH)]
        return [Piece(i=i, stream=s, offset=k * SIZE, seq=i * SIZE, data=bytes([s]) * SIZE) for i, (k, s) in enumerate(at)]

    def waiting(line_of, pieces, lost, seen):
        """Packets among the first `seen` that have arrived and not been handed over."""
        rx = Receiver(line_of)
        for p in pieces[:seen]:
            if p.i != lost:
                rx.arrive(p)

        def given(p):
            line, start = line_of(p)
            return start + SIZE <= rx.due[line]

        held = [p.i for p in pieces[:seen] if p.i != lost and not given(p)]
        rx.arrive(pieces[lost])
        assert all(given(p) for p in pieces[:seen]), "the second copy frees everything"
        return held

    def behind(order, lost):
        """How many packets reach the client between the lost one and its second copy, from the event-driven simulation."""
        cfg = {"rttMs": 50.0, "txMs": 2.5, "streams": STREAMS, "perStream": EACH, "sched": "interleaved" if order == "mixed" else "sequential", "drop": lost}
        r = simulate("tcp", cfg)
        repaired = r["arrived"][lost]
        return sum(1 for i, t in enumerate(r["arrived"]) if i > lost and t < repaired)

    # Any order of arrival, with repeats that are cut differently, gives every
    # line its bytes once and in order, and leaves nothing behind.
    rng = random.Random(1)
    for line_of in (tcp, quic):
        for _ in range(300):
            data = {}
            for p in wire("mixed"):
                line, start = line_of(p)
                data.setdefault(line, bytearray()).extend(rng.randbytes(SIZE))
            pieces = []
            for line, whole in data.items():
                for copies in range(2):
                    cuts = sorted({0, len(whole), *rng.sample(range(1, len(whole)), 6)})
                    pieces += [Piece(stream=line, offset=a, seq=a, data=bytes(whole[a:b])) for a, b in zip(cuts, cuts[1:])]
            rng.shuffle(pieces)
            rx, out = Receiver(line_of), defaultdict(bytes)
            for p in pieces:
                line, ready = rx.arrive(p)
                out[line] += ready
            assert out == data and not any(rx.early.values())

    cases = []
    for order in ("mixed", "turn"):
        for lost in range(STREAMS * EACH):
            seen = STREAMS * EACH if lost + 3 >= STREAMS * EACH else lost + 1 + behind(order, lost)
            pieces = wire(order)
            cases.append({"order": order, "lost": lost, "seen": seen, "tcp": waiting(tcp, pieces, lost, seen), "quic": waiting(quic, pieces, lost, seen)})
    if "--fixture" in sys.argv:
        json.dump(cases, sys.stdout, separators=(",", ":"))
        print()
    else:
        print(f"{len(cases)} losses and 600 shuffled arrivals: ok, in {os.path.basename(__file__)}")
