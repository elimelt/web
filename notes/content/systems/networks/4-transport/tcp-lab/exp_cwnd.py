"""Congestion window per round on Linux loopback, read from TCP_INFO.

Loopback has no propagation delay, so each round is driven by the
application: the sender writes exactly cwnd full segments, waits until every
one is acknowledged, and reads tcpi_snd_cwnd and tcpi_snd_ssthresh. Each
round is therefore one window, as in the textbook per-RTT description.

At a chosen round an iptables rule on lo drops one data packet of this
connection only (matched by port, the nth matching packet), so the round
contains one loss that duplicate ACKs reveal. The cwnd and ssthresh after
recovery give the multiplicative decrease of each algorithm; the following
rounds give its growth in congestion avoidance.

Run as root: python3 exp_cwnd.py > results_cwnd.json
"""
import json
import platform
import socket
import subprocess
import sys
import threading
import time

from capture import Capture
from tcpinfo import CA_STATES, tcp_info

HOST = "127.0.0.1"
MAXSEG = 1448


EVERY = 1000000


def dropped(port):
    out = subprocess.run(["iptables", "-w", "-L", "INPUT", "-v", "-n", "-x"], capture_output=True, text=True).stdout
    for line in out.splitlines():
        if f"dpt:{port}" in line and "DROP" in line:
            return int(line.split()[0])
    return 0


def ipt(action, port, nth):
    """Drop the nth (1-based) data packet to `port` seen after the rule is added.

    With iptables-nft, nth mode becomes an incrementing counter that matches
    when (count mod --every) == --packet, counting from 0, so --packet nth - 1
    matches packet number nth (checked against the rule's packet counter).
    On loopback a "packet" is a GSO super-packet that can carry tens of
    segments, so one drop removes a run of consecutive segments.
    """
    rule = ["INPUT", "-i", "lo", "-p", "tcp", "--dport", str(port),
            "-m", "statistic", "--mode", "nth", "--every", str(EVERY), "--packet", str(nth - 1), "-j", "DROP"]
    subprocess.run(["iptables", "-w", action] + rule, check=True)


def wait_acked(c, limit=5.0):
    t0 = time.monotonic()
    while time.monotonic() - t0 < limit:
        x = tcp_info(c)
        if x["unacked"] == 0 and x["notsent_bytes"] == 0:
            return x
        time.sleep(0.0002)
    return tcp_info(c)


def loss_trace(segs, port, mss):
    """Segments ACKed in the round before the first retransmission, and the
    highest segment sent by then, both counted from the round's first byte."""
    data = [g for g in segs if g["dport"] == port and g["len"] > 0]
    acks = [g for g in segs if g["sport"] == port]
    if not data:
        return None
    base = data[0]["seq"]
    sent_end, retx = 0, None
    for g in data:
        if g["seq"] - base < sent_end:
            retx = g
            break
        sent_end = max(sent_end, g["seq"] - base + g["len"])
    if retx is None:
        return {"retransmission_seen": False}
    acked = max((a["ack"] - base for a in acks if a["t"] <= retx["t"]), default=0)
    orig = next(g for g in data if g["seq"] <= retx["seq"] < g["seq"] + g["len"])
    return {
        "since_original_us": (retx["t"] - orig["t"]) * 1e6,
        "retransmission_seen": True,
        "hole_starts_at_segment": (retx["seq"] - base) // mss,
        "segments_acked_before_retransmit": acked // mss,
        "segments_sent_before_retransmit": sent_end // mss,
        "retransmit_after_us": (retx["t"] - data[0]["t"]) * 1e6,
    }


def run(cc, port, loss_round, rounds, drop_nth):
    srv = socket.socket()
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.setsockopt(socket.IPPROTO_TCP, socket.TCP_MAXSEG, MAXSEG)
    srv.bind((HOST, port))
    srv.listen()
    c = socket.socket()
    c.setsockopt(socket.IPPROTO_TCP, socket.TCP_MAXSEG, MAXSEG)
    c.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    c.setsockopt(socket.IPPROTO_TCP, socket.TCP_CONGESTION, cc.encode())
    c.connect((HOST, port))
    s, _ = srv.accept()

    def rx():
        try:
            while s.recv(1 << 20):
                pass
        except OSError:
            pass
    th = threading.Thread(target=rx, daemon=True)
    th.start()
    x = wait_acked(c)
    mss = x["snd_mss"]
    out = []
    for r in range(rounds):
        before = x
        cw = before["snd_cwnd"]
        if r == loss_round:
            ipt("-I", port, drop_nth)
        drops = 0
        cap = Capture([port]) if r == loss_round else None
        if cap:
            cap.__enter__()
        try:
            c.sendall(b"d" * (cw * mss))
            x = wait_acked(c)
        finally:
            if r == loss_round:
                drops = dropped(port)
                ipt("-D", port, drop_nth)
                cap.__exit__(None, None, None)
        out.append({
            "round": r, "cwnd_before": cw, "sent_segments": cw,
            "cwnd_after": x["snd_cwnd"], "ssthresh_after": x["snd_ssthresh"],
            "ca_state": CA_STATES.get(x["ca_state"], x["ca_state"]),
            "retrans_total": x["total_retrans"], "loss_round": r == loss_round, "packets_dropped": drops,
            "loss_trace": loss_trace(cap.segs, port, mss) if cap else None,
            "rwnd_limited_us": x["rwnd_limited"], "snd_wnd_segments": x["snd_wnd"] // mss, "snd_mss": mss,
        })
        if x["snd_cwnd"] > 3000:
            break
    c.close()
    s.close()
    srv.close()
    return out


if __name__ == "__main__":
    runs = int(sys.argv[1]) if len(sys.argv) > 1 else 3
    res = {"kernel": platform.release(), "maxseg_option": MAXSEG, "runs": {}}
    port = 45100
    # The loss round sends 128 segments as three GSO packets. Dropping the
    # second leaves later segments to be SACKed (a hole in mid-window);
    # dropping the third removes the tail of the window.
    for cc in ("reno", "cubic"):
        for where, nth in (("mid", 2), ("tail", 3)):
            key = f"{cc}_{where}"
            res["runs"][key] = []
            for k in range(runs):
                port += 1
                res["runs"][key].append(run(cc, port, loss_round=4, rounds=14, drop_nth=nth))
    json.dump(res, sys.stdout, indent=1)
