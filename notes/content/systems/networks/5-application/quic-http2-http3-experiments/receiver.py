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
        # for each line, the data that came too soon
        self.early = defaultdict(dict)

    def arrive(self, piece):
        line, place = self.line_of(piece)
        early = self.early[line]
        if place >= self.due[line]:
            early[place] = piece
        while self.due[line] in early:
            piece = early.pop(self.due[line])
            self.due[line] += len(piece.data)
            yield piece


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

    STREAMS, EACH, SIZE = 6, 8, 1200

    def wire(order):
        """The figure's 48 packets in sending order, as pieces with both addresses."""
        at = [(k, s) for k in range(EACH) for s in range(STREAMS)] if order == "mixed" else [(k, s) for s in range(STREAMS) for k in range(EACH)]
        return [Piece(i=i, stream=s, offset=k * SIZE, seq=i * SIZE, data=bytes([s]) * SIZE) for i, (k, s) in enumerate(at)]

    def waiting(line_of, pieces, lost, seen):
        """Packets among the first `seen` that have arrived and not been handed over."""
        rx, given = Receiver(line_of), set()
        for p in pieces[:seen]:
            if p.i != lost:
                given |= {q.i for q in rx.arrive(p)}
        held = [p.i for p in pieces[:seen] if p.i != lost and p.i not in given]
        given |= {q.i for q in rx.arrive(pieces[lost])}
        assert given == {p.i for p in pieces[:seen]} | {lost}, "the second copy frees everything"
        return held

    def behind(order, lost):
        """How many packets reach the client between the lost one and its second copy, from the event-driven simulation."""
        cfg = {"rttMs": 50.0, "txMs": 2.5, "streams": STREAMS, "perStream": EACH, "sched": "interleaved" if order == "mixed" else "sequential", "drop": lost}
        r = simulate("tcp", cfg)
        repaired = r["arrived"][lost]
        return sum(1 for i, t in enumerate(r["arrived"]) if i > lost and t < repaired)

    # Any order of arrival, with repeats, comes out in order within each line.
    rng = random.Random(1)
    for line_of in (tcp, quic):
        for _ in range(300):
            pieces = wire(rng.choice(["mixed", "turn"]))
            rx, out = Receiver(line_of), []
            for p in rng.sample(pieces + pieces[:9], len(pieces) + 9):
                out += rx.arrive(p)
            assert len(out) == len(pieces)
            for line in {line_of(p)[0] for p in pieces}:
                places = [line_of(p)[1] for p in out if line_of(p)[0] == line]
                assert places == sorted(places)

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
