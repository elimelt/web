"""Independent reference for the hol-loss figure's model.

The figure's model.ts computes the loss-detection time in closed form. This
script instead runs a discrete-event simulation: packets leave the sender in
link slots, arrive after the one-way delay, the receiver acknowledges each
one, and the sender processes every ACK as it arrives, running
DetectAndRemoveLostPackets from RFC 9002 Appendix A.10 (QUIC) or counting
duplicate ACKs (TCP, RFC 5681 §3.2), with RFC 9002's loss timer. It writes the
fixture that test/hol-loss.test.mjs compares the model against:

    python3 model_reference.py > ../../../../../quartz-site/plugins/mdx/test/hol-loss.fixture.json
"""

import heapq
import itertools
import json
import random

K_PACKET_THRESHOLD = 3
K_TIME_THRESHOLD = 9 / 8
K_GRANULARITY = 1.0
DUP_THRESH = 3


def stream_of(i, c):
    if c["sched"] == "interleaved":
        return i % c["streams"], i // c["streams"]
    return i // c["perStream"], i % c["perStream"]


def simulate(proto, c):
    n = c["streams"] * c["perStream"]
    tx, d = c["txMs"], c["rttMs"] / 2
    drop = c["drop"]
    srtt = latest_rtt = c["rttMs"] + tx
    events, seq = [], itertools.count()

    def at(t, kind, *data):
        # At equal times the sender handles ACKs and timers before it picks the
        # next packet for a free slot, so a loss detected at a slot boundary is
        # retransmitted in that slot.
        heapq.heappush(events, (t, 1 if kind == "slot" else 0, next(seq), kind, data))

    # sender state
    next_orig = 0
    retx_queue = []  # originals (by index) waiting to be retransmitted
    link_busy_until = 0.0
    sending = False
    pn = itertools.count()  # QUIC packet numbers; TCP uses the original index
    sent = {}  # packet number -> (original index, time sent)
    acked = set()
    largest_acked = -1
    loss_time = None
    dupacks = 0
    detect = None
    retransmit_at = None
    arrived = {}
    # receiver state (TCP): next expected original index
    have = set()
    rcv_next = 0

    def send_next(t):
        nonlocal next_orig, sending, link_busy_until, retransmit_at
        if retx_queue:
            orig = retx_queue.pop(0)
            retransmit_at = t
        elif next_orig < n:
            orig = next_orig
            next_orig += 1
        else:
            sending = False
            return
        sending = True
        p = next(pn) if proto == "quic" else orig
        if proto == "quic":
            sent[p] = (orig, t)
        else:
            sent.setdefault(orig, (orig, t))
        link_busy_until = t + tx
        lost = orig == drop and retransmit_at is None
        if not lost:
            at(t + tx + d, "arrive", p, orig)
        at(t + tx, "slot")

    def declare(t, rule):
        nonlocal detect
        if detect is None:
            detect = (t, rule)
            retx_queue.append(drop)
            if not sending:
                send_next(t)

    def quic_detect(t):
        nonlocal loss_time
        loss_time = None
        loss_delay = max(K_TIME_THRESHOLD * max(latest_rtt, srtt), K_GRANULARITY)
        lost_send_time = t - loss_delay
        for p, (orig, ts) in sorted(sent.items()):
            if p in acked or p > largest_acked:
                continue
            if ts <= lost_send_time + 1e-9 or largest_acked >= p + K_PACKET_THRESHOLD:
                rule = "time" if not largest_acked >= p + K_PACKET_THRESHOLD else "packet"
                acked.add(p)  # removed from sent_packets
                declare(t, rule)
            else:
                lt = ts + loss_delay
                loss_time = lt if loss_time is None else min(loss_time, lt)
        if loss_time is not None:
            at(loss_time, "timer", loss_time)

    send_next(0.0)
    while events:
        t, _, _, kind, data = heapq.heappop(events)
        if kind == "slot":
            send_next(t)
        elif kind == "arrive":
            p, orig = data
            arrived.setdefault(orig, t)
            if proto == "tcp":
                have.add(orig)
                while rcv_next in have:
                    rcv_next += 1
                at(t + d, "ack", rcv_next, orig)
            else:
                at(t + d, "ack", p, orig)
        elif kind == "ack":
            if proto == "tcp":
                cum, orig = data
                if drop is not None and cum == drop and orig > drop and detect is None:
                    dupacks += 1  # an out-of-order segment: the ACK repeats the hole's sequence number
                    if dupacks >= DUP_THRESH:
                        declare(t, "dupack")
            else:
                p, orig = data
                acked.add(p)
                largest_acked = max(largest_acked, p)
                quic_detect(t)
        elif kind == "timer":
            if loss_time is not None and abs(loss_time - data[0]) < 1e-12:
                quic_detect(t)

    out_pkts = []
    if proto == "tcp":
        ready = 0.0
        for i in range(n):
            ready = max(ready, arrived[i])
            out_pkts.append((arrived[i], ready))
    else:
        ready = [0.0] * c["streams"]
        for i in range(n):
            s, _ = stream_of(i, c)
            ready[s] = max(ready[s], arrived[i])
            out_pkts.append((arrived[i], ready[s]))
    return {
        "arrived": [round(a, 9) for a, _ in out_pkts],
        "delivered": [round(b, 9) for _, b in out_pkts],
        "detectAt": None if detect is None else round(detect[0], 9),
        "rule": None if detect is None else detect[1],
        "retransmitAt": None if retransmit_at is None else round(retransmit_at, 9),
    }


def main():
    rng = random.Random(9002)
    cases = []
    fixed = [
        {"rttMs": 50, "txMs": 1, "streams": 3, "perStream": 10, "sched": "interleaved", "drop": 7},
        {"rttMs": 20, "txMs": 1, "streams": 3, "perStream": 10, "sched": "interleaved", "drop": 7},
        {"rttMs": 100, "txMs": 1, "streams": 3, "perStream": 10, "sched": "sequential", "drop": 12},
        {"rttMs": 50, "txMs": 1, "streams": 3, "perStream": 10, "sched": "interleaved", "drop": None},
    ]
    configs = list(fixed)
    while len(configs) < 100:
        streams = rng.randint(1, 5)
        per = rng.randint(2, 12)
        n = streams * per
        if n < 4:
            continue
        configs.append({
            "rttMs": rng.choice([5, 10, 20, 30, 50, 80, 100, 200]) + rng.choice([0, 0.5]),
            "txMs": rng.choice([0.1, 0.5, 1, 2, 5]),
            "streams": streams,
            "perStream": per,
            "sched": rng.choice(["interleaved", "sequential"]),
            "drop": rng.choice([None] + list(range(n - 3))),
        })
    for c in configs:
        for proto in ("tcp", "quic"):
            cases.append({"proto": proto, "config": c, **simulate(proto, c)})
    json.dump(cases, open("/dev/stdout", "w"), separators=(",", ":"))


if __name__ == "__main__":
    main()
