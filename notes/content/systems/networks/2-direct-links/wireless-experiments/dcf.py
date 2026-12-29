"""Two laptops that always have a frame for one access point.

An event simulation of 802.11a's contention rules (DCF) in microseconds, for
laptops that hear each other and for laptops that hear only the access point,
with and without RTS/CTS. A frame is received if nothing else its receiver can
hear overlaps it. There is no noise, no capture, and no propagation delay.

    python3 dcf.py            the table in the note, written to dcf.json
    python3 -m unittest dcf   the checks at the end of this file
"""
import heapq
import json
import random
import statistics
import sys
import unittest

SLOT, SIFS = 9, 16
DIFS = SIFS + 2 * SLOT
CW_MIN, CW_MAX = 15, 1023
RETRIES = 7
PAYLOAD = 1500
DATA_BYTES = 24 + 8 + PAYLOAD + 4  # MAC header, LLC/SNAP, packet, checksum
AP = 2


def airtime(length, rate):
    """Microseconds for `length` bytes, checksum included, at `rate` Mbit/s."""
    symbols = -(-(16 + 8 * length + 6) // (4 * rate))
    return 16 + 4 + 4 * symbols


class Times:
    def __init__(self, rate):
        basic = min(rate, 24)
        self.data = airtime(DATA_BYTES, rate)
        self.ack = airtime(14, basic)
        self.rts = airtime(20, basic)
        self.cts = airtime(14, basic)
        # How long a sender waits for the start of an answer.
        self.timeout = SIFS + SLOT + 20


class Sim:
    def __init__(self, rate, visible, handshake, seed, retries=RETRIES):
        self.t = Times(rate)
        self.rng = random.Random(seed)
        self.handshake, self.retries = handshake, retries
        self.hears = {0: {AP}, 1: {AP}, AP: {0, 1}}
        if visible:
            self.hears[0].add(1)
            self.hears[1].add(0)
        self.now, self.events, self.order = 0, [], 0
        self.on_air = []                  # frames being sent
        self.idle_since = [0, 0]          # None while a laptop senses energy
        self.nav = [0, 0]
        self.cw = [CW_MIN, CW_MIN]
        self.tries = [0, 0]
        self.left = [self.draw(0), self.draw(1)]
        self.contending = [True, True]
        self.count_from = [0, 0]
        self.epoch = [0, 0]               # cancels stale timers
        self.waiting = [None, None]       # the answer a laptop expects
        self.delivered, self.lost, self.sent = [0, 0], 0, 0

    def draw(self, i):
        return self.rng.randint(0, self.cw[i])

    def at(self, time, fn, *args):
        self.order += 1
        heapq.heappush(self.events, (time, self.order, fn, args))

    def start_counting(self, i):
        """Send after a DIFS and the slots still to go, unless something comes up."""
        if not self.contending[i] or self.idle_since[i] is None:
            return
        self.epoch[i] += 1
        begin = max(self.idle_since[i], self.nav[i])
        # After a timeout the slots start now, though the channel fell idle earlier.
        self.count_from[i] = max(begin + DIFS, self.now)
        self.at(self.count_from[i] + self.left[i] * SLOT, self.attempt, i, self.epoch[i])

    def freeze(self, i):
        """The channel went busy: keep the slots that are left."""
        if not self.contending[i]:
            return
        gone = (self.now - self.count_from[i]) // SLOT
        if gone >= self.left[i]:
            return                        # it sends in this very slot, too late to stop
        self.left[i] -= max(0, gone)
        self.epoch[i] += 1

    def attempt(self, i, epoch):
        if epoch != self.epoch[i] or not self.contending[i]:
            return
        self.contending[i] = False
        self.sent += 1
        if self.handshake:
            rest = 3 * SIFS + self.t.cts + self.t.data + self.t.ack
            self.send(i, AP, "RTS", self.t.rts, rest)
        else:
            self.send(i, AP, "DATA", self.t.data, SIFS + self.t.ack)

    def send(self, src, dst, kind, length, nav):
        frame = {"src": src, "dst": dst, "kind": kind, "nav": nav, "hurt": set()}
        for n in (0, 1, AP):
            # Overlaps, and stations that are themselves sending, hear nothing whole.
            others = [f for f in self.on_air if f["src"] in self.hears[n] or f["src"] == n]
            if n == src:
                for f in self.on_air:
                    f["hurt"].add(n)
            elif src in self.hears[n] and others:
                frame["hurt"].add(n)
                for f in others:
                    f["hurt"].add(n)
        self.on_air.append(frame)
        for i in (0, 1):
            if i == src or src in self.hears[i]:
                if self.idle_since[i] is not None:
                    self.idle_since[i] = None
                    if i != src:
                        self.freeze(i)
        self.at(self.now + length, self.end, frame)

    def end(self, frame):
        self.on_air.remove(frame)
        src, dst, kind = frame["src"], frame["dst"], frame["kind"]
        for i in (0, 1):
            if i != src and i != dst and src in self.hears[i] and i not in frame["hurt"]:
                self.nav[i] = max(self.nav[i], self.now + frame["nav"])
        whole = dst not in frame["hurt"]
        if dst == AP:
            i = src
            self.waiting[i] = "CTS" if kind == "RTS" else "ACK"
            self.at(self.now + self.t.timeout, self.give_up, i, self.sent, self.waiting[i])
            if whole:
                self.at(self.now + SIFS, self.answer, i, kind)
        elif whole and self.waiting[dst] == kind:
            self.waiting[dst] = None
            if kind == "CTS":
                self.at(self.now + SIFS, self.send, dst, AP, "DATA", self.t.data, SIFS + self.t.ack)
            else:
                self.delivered[dst] += 1
                self.next_frame(dst)
        for i in (0, 1):
            if self.idle_since[i] is None and not any(f["src"] == i or f["src"] in self.hears[i] for f in self.on_air):
                self.idle_since[i] = self.now
                self.start_counting(i)

    def answer(self, i, kind):
        if any(f["src"] == AP for f in self.on_air):
            return
        if kind == "RTS":
            self.send(AP, i, "CTS", self.t.cts, 2 * SIFS + self.t.data + self.t.ack)
        else:
            self.send(AP, i, "ACK", self.t.ack, 0)

    def give_up(self, i, attempt, answer):
        # An answer that has begun is waited for to its end.
        if self.waiting[i] != answer:
            return
        coming = [f for f in self.on_air if f["src"] == AP and f["dst"] == i]
        if coming:
            self.at(self.now + self.t.ack, self.give_up, i, attempt, answer)
            return
        self.waiting[i] = None
        self.tries[i] += 1
        if self.tries[i] > self.retries:
            self.lost += 1
            self.next_frame(i)
            return
        self.cw[i] = min(CW_MAX, 2 * self.cw[i] + 1)
        self.contend(i)

    def next_frame(self, i):
        self.cw[i], self.tries[i] = CW_MIN, 0
        self.contend(i)

    def contend(self, i):
        self.left[i] = self.draw(i)
        self.contending[i] = True
        if self.idle_since[i] is not None:
            self.start_counting(i)

    def run(self, duration):
        for i in (0, 1):
            self.start_counting(i)
        while self.events[0][0] < duration:
            self.now, _, fn, args = heapq.heappop(self.events)
            fn(*args)
        return self


def bianchi(rate, handshake, n=2):
    """Frames per microsecond for n stations that all hear each other (Bianchi, 2000)."""
    t = Times(rate)
    w, m = CW_MIN + 1, 6
    lo, hi = 0.0, 1.0
    for _ in range(100):
        tau = (lo + hi) / 2
        p = 1 - (1 - tau) ** (n - 1)
        model = 2 / (1 + w + p * w * sum((2 * p) ** k for k in range(m)))
        lo, hi = (tau, hi) if model > tau else (lo, tau)
    one = n * tau * (1 - tau) ** (n - 1)
    idle = (1 - tau) ** n
    ask = t.rts + SIFS + t.cts + SIFS if handshake else 0
    ok = ask + t.data + SIFS + t.ack + DIFS
    bad = (t.rts if handshake else t.data) + t.timeout
    return one / (idle * SLOT + one * ok + (1 - idle - one) * bad)


def goodput(rate, visible, handshake, seeds=10, seconds=20):
    out = []
    for seed in range(seeds):
        s = Sim(rate, visible, handshake, seed).run(seconds * 1_000_000)
        out.append((sum(s.delivered) * PAYLOAD * 8 / seconds / 1e6, 1 - sum(s.delivered) / s.sent, s.lost / (s.lost + sum(s.delivered))))
    return [statistics.mean(x) for x in zip(*out)] + [statistics.stdev(x[0] for x in out)]


class Checks(unittest.TestCase):
    def test_airtime(self):
        # What Linux computes in ieee80211_frame_duration, less the SIFS it adds.
        self.assertEqual([airtime(14, 24), airtime(20, 24), airtime(1536, 54), airtime(1536, 6)], [28, 28, 248, 2072])

    def test_bianchi(self):
        for rate in (6, 54):
            for handshake in (False, True):
                s = Sim(rate, True, handshake, 1, retries=10**9).run(100_000_000)
                self.assertLess(abs(sum(s.delivered) / 100_000_000 / bianchi(rate, handshake) - 1), 0.025, (rate, handshake))

    def test_hidden_plain_collides_most(self):
        self.assertGreater(goodput(6, True, False, 2, 5)[0], 2 * goodput(6, False, False, 2, 5)[0])


if __name__ == "__main__":
    rows = []
    for rate in (54, 6):
        for visible in (True, False):
            for handshake in (False, True):
                mbit, fail, drop, sd = goodput(rate, visible, handshake)
                rows.append(dict(rate=rate, hear_each_other=visible, handshake=handshake, mbit=round(mbit, 2), sd=round(sd, 3), attempts_failed=round(fail, 3), dropped=round(drop, 4)))
                print(rows[-1])
    if "--dry" not in sys.argv:
        with open("dcf.json", "w") as f:
            json.dump({"payload": PAYLOAD, "seeds": 10, "seconds": 20, "rows": rows}, f, indent=1)
