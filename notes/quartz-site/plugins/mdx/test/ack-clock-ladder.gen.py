"""Independent reference for the ack-clock-ladder figure.

A separate discrete-event simulation of the same network (1 Gb/s access link,
10 Mb/s bottleneck, 1 ms and 19 ms one-way propagation, 1500-byte segments,
40-byte ACKs, a fixed window, optional delayed ACKs and a held run of ACKs at
the router). Writes ack-clock-ladder.fixture.json with every segment's and
every ACK's event times (rounded to 1e-9 ms) for a set of configurations. Run from this directory:
python3 ack-clock-ladder.gen.py
"""
import heapq
import json

SEG, ACKB = 12000, 320
ACC, BN = 1e9, 10e6
P1, P2 = 1.0, 19.0
HORIZON, RUN_UNTIL, DELACK = 130.0, 155.0, 200.0


def ms(bits, rate):
    return bits / rate * 1000


def simulate(window, delayed, hold):
    events = []
    counter = [0]

    def at(t, kind, data):
        heapq.heappush(events, (t, counter[0], kind, data))
        counter[0] += 1

    free = {"acc": 0.0, "bn": 0.0, "rbn": 0.0, "racc": 0.0}
    segs, acks, held_now = [], [], []
    st = {"next": 1, "acked": 0, "rcvd": 0, "pending": 0, "token": 0}

    def send_new(t):
        while st["next"] <= st["acked"] + window and t <= HORIZON:
            k = st["next"]
            st["next"] += 1
            start = max(t, free["acc"])
            free["acc"] = start + ms(SEG, ACC)
            seg = {"k": k, "release": t, "sendStart": start, "atRouter": free["acc"] + P1}
            segs.append(seg)
            at(seg["atRouter"], "seg_router", seg)

    def ack_out(t):
        st["pending"] = 0
        st["token"] += 1
        start = max(t, free["rbn"])
        free["rbn"] = start + ms(ACKB, BN)
        a = {"n": st["rcvd"], "sent": start, "atRouter": free["rbn"] + P2, "held": False}
        acks.append(a)
        at(a["atRouter"], "ack_router", a)

    def forward(a, t):
        a["released"] = t
        start = max(t, free["racc"])
        free["racc"] = start + ms(ACKB, ACC)
        a["atSender"] = free["racc"] + P1
        at(a["atSender"], "ack_sender", a)

    send_new(0.0)
    while events:
        t, _, kind, d = heapq.heappop(events)
        if t > RUN_UNTIL:
            break
        if kind == "seg_router":
            d["depStart"] = max(t, free["bn"])
            d["depEnd"] = d["depStart"] + ms(SEG, BN)
            free["bn"] = d["depEnd"]
            d["atRecv"] = d["depEnd"] + P2
            at(d["atRecv"], "seg_recv", d)
        elif kind == "seg_recv":
            st["rcvd"] += 1
            st["pending"] += 1
            if not delayed or st["pending"] >= 2:
                ack_out(t)
            else:
                st["token"] += 1
                at(t + DELACK, "timer", st["token"])
        elif kind == "timer":
            if d == st["token"] and st["pending"] > 0:
                ack_out(t)
        elif kind == "ack_router":
            if hold and hold[0] <= d["n"] <= hold[1]:
                d["held"] = True
                held_now.append(d)
                if d["n"] == hold[1]:
                    for a in held_now:
                        forward(a, t)
                    held_now.clear()
                continue
            if hold and held_now and d["n"] > hold[1]:
                for a in held_now:
                    forward(a, t)
                held_now.clear()
            forward(d, t)
        elif kind == "ack_sender":
            if d["n"] > st["acked"]:
                st["acked"] = d["n"]
                send_new(t)
    return {"segs": segs, "acks": acks}


def main():
    configs = []
    for w in (10, 20, 40):
        for delayed in (False, True):
            holds = [None, [3, 8], [12, 20], [w + 4, w + 9]]
            if delayed:
                holds = [None, [4, 10], [12, 20], [w + 4, w + 10]]
            for h in holds:
                configs.append({"window": w, "delayed": delayed, "hold": h})
    r = lambda x: round(x, 9)
    out = []
    for c in configs:
        run = simulate(c["window"], c["delayed"], c["hold"])
        segs = [[s["k"]] + [r(s.get(f, 0.0)) for f in ("release", "sendStart", "atRouter", "depStart", "depEnd", "atRecv")] for s in run["segs"]]
        acks = [[a["n"]] + [r(a.get(f, 0.0)) for f in ("sent", "atRouter", "released", "atSender")] + [a["held"]] for a in run["acks"]]
        out.append({"config": c, "segs": segs, "acks": acks})
    with open("ack-clock-ladder.fixture.json", "w") as f:
        json.dump(out, f)


if __name__ == "__main__":
    main()
