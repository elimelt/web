"""Independent reference for the figure's model (socket-timeline/model.ts).

    python3 figure_reference.py     # checks, then writes figure_fixtures.json

From the recorded syscalls and segments in figure.json it derives, per the
TCP state machine of RFC 9293 section 3.3.2 and Linux's accept queue:

  - each socket's states over time (client socket, the server's socket for
    each connection, the listener), with ESTABLISHED split into "queued"
    (completed handshake, not yet accepted) and accepted;
  - the accept-queue length over time;
  - every SYN, whether the listener answered it, and the queue length when it
    arrived.

Then it checks the derivation against things it did not use: the kernel's
own /proc/net/tcp observations (samples.json), the peer port each accept()
returned, and Linux's admission rule (a SYN is dropped exactly when the queue
holds limit + 1 connections, sk_acceptq_is_full in include/net/sock.h).
"""

import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
HALF = 1 << 31


def covers(ack, seq):
    """ack acknowledges the byte at seq (mod 2^32)."""
    return (ack - seq - 1) % (1 << 32) < HALF


def derive(sc):
    port, end = sc["port"], sc["end"]
    sockets = {}  # key "lport-rport" -> list of [state, t0, t1, queued]
    state = {}

    def setst(key, st, t, queued=False):
        iv = sockets.setdefault(key, [])
        if iv and iv[-1][2] is None:
            iv[-1][2] = t
        if st is not None:
            iv.append([st, t, None, queued])
        state[key] = st

    events = [(p[0], 0, i, "pkt", p) for i, p in enumerate(sc["packets"])]
    for i, c in enumerate(sc["calls"]):
        if c[1] == "listen":
            events.append((c[3], 1, i, "listen", c))
        if c[1] == "accept" and c[3] is not None:
            events.append((c[3], 1, i, "accept", c))
    events.sort(key=lambda e: (e[0], e[1], e[2]))

    lkey = f"{port}-0"
    queue, qsteps, syns, accepted, fin_seq = [], [], [], [], {}
    pk = sc["packets"]
    for t, _, idx, kind, x in events:
        if kind == "listen":
            setst(lkey, "LISTEN", t)
            qsteps.append([t, 0])
        elif kind == "accept":
            c = queue.pop(0)
            accepted.append({"t": t, "port": c, "peer": x[4] if isinstance(x[4], int) and x[4] > 100 else None})
            setst(f"{port}-{c}", "ESTABLISHED", t, False)
            qsteps.append([t, len(queue)])
        else:
            _, sp, dp, fl, seq, ack, n = x
            to_srv = dp == port
            c = sp if to_srv else dp
            ck, sk = f"{c}-{port}", f"{port}-{c}"
            me, peer = (ck, sk) if to_srv else (sk, ck)
            if fl == "S":
                answered = False
                for q in pk[idx + 1:]:
                    if q[1] == c and q[3] == "S":
                        break
                    if q[2] == c and q[3] == "S.":
                        answered = True
                        break
                syns.append({"t": t, "port": c, "answered": answered, "queue": len(queue),
                             "retransmission": state.get(ck) == "SYN_SENT"})
                if state.get(ck) != "SYN_SENT":
                    setst(ck, "SYN_SENT", t)
                if answered and state.get(sk) != "SYN_RECV":
                    setst(sk, "SYN_RECV", t)
                continue
            if fl == "S.":
                setst(ck, "ESTABLISHED", t)
                continue
            # ACK side: does this segment acknowledge the receiver's FIN?
            if peer in fin_seq and covers(ack, fin_seq[peer]):
                st = state.get(peer)
                if st == "FIN_WAIT1":
                    setst(peer, "TIME_WAIT" if "F" in fl else "FIN_WAIT2", t)
                elif st == "CLOSING":
                    setst(peer, "TIME_WAIT", t)
                elif st == "LAST_ACK":
                    setst(peer, None, t)
                fin_seq.pop(peer)
                handled_peer_fin = True
            else:
                handled_peer_fin = False
            if to_srv and state.get(sk) == "SYN_RECV" and "F" not in fl:
                setst(sk, "ESTABLISHED", t, True)
                queue.append(c)
                qsteps.append([t, len(queue)])
            if "F" in fl:
                fin_seq[me] = seq + n
                st = state.get(me)
                setst(me, {"ESTABLISHED": "FIN_WAIT1", "CLOSE_WAIT": "LAST_ACK"}.get(st, st), t)
                pst = state.get(peer)
                if pst == "ESTABLISHED":
                    setst(peer, "CLOSE_WAIT", t)
                elif pst == "FIN_WAIT2":
                    setst(peer, "TIME_WAIT", t)
                elif pst == "FIN_WAIT1" and not handled_peer_fin:
                    setst(peer, "CLOSING", t)
    for iv in sockets.values():
        if iv and iv[-1][2] is None:
            iv[-1][2] = end
    return {"sockets": sockets, "queue": qsteps, "syns": syns, "accepted": accepted}


def state_at(iv, t):
    return [x for x in iv if x[1] <= t <= x[2]]


def check(name, sc, out, samples):
    lim = sc["limit"]
    for s in out["syns"]:
        assert s["answered"] == (s["queue"] <= lim), (name, s)
    for a in out["accepted"]:
        assert a["peer"] is None or a["peer"] == a["port"], (name, a)
    checked = 0
    for s in samples:
        iv = out["sockets"].get(s["sock"], [])
        win = [x for x in iv if x[1] <= s["t1"] and x[2] >= s["t0"]]
        if s["state"] == "gone":
            if s["sock"].endswith("-0"):
                continue  # the listener's close() was not logged
            assert not iv or iv[-1][2] <= s["t1"] or iv[-1][0] is None, (name, s, iv)
        else:
            assert any(x[0] == s["state"] for x in win), (name, s, win)
        if s["sock"].endswith("-0") and s["state"] == "LISTEN":
            qs = [q for q in out["queue"] if q[0] <= s["t1"]]
            vals = {q[1] for q in out["queue"] if s["t0"] <= q[0] <= s["t1"]}
            vals.add(qs[-1][1] if qs else 0)
            prior = [q for q in out["queue"] if q[0] <= s["t0"]]
            vals.add(prior[-1][1] if prior else 0)
            assert s["queue"] in vals, (name, s, vals)
        checked += 1
    return checked


def main():
    fig = json.load(open(os.path.join(HERE, "figure.json")))
    smp = json.load(open(os.path.join(HERE, "samples.json")))
    fx = {}
    for name, sc in fig.items():
        out = derive(sc)
        n = check(name, sc, out, smp[name])
        drops = sum(not s["answered"] for s in out["syns"])
        if "counters" in sc:
            # ListenOverflows also counts drops after the figure's window
            assert drops <= sc["counters"]["ListenOverflows"], (name, drops)
        print(f"{name}: {len(out['sockets'])} sockets, {drops} SYNs dropped, "
              f"max queue {max(q[1] for q in out['queue'])}, {n} /proc samples consistent")
        fx[name] = out
    with open(os.path.join(HERE, "figure_fixtures.json"), "w") as f:
        json.dump(fx, f, separators=(",", ":"))


if __name__ == "__main__":
    main()
