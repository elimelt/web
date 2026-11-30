"""Connection setup, release and TIME_WAIT on Linux loopback.

1. Handshake and close timing: N connections, each captured with kernel
   timestamps. Two close patterns: the passive side closes at once (its ACK of
   the FIN can ride on its own FIN) and the passive side closes 50 ms later
   (four separate segments).
2. TIME_WAIT lifetime: three actively closed connections are watched in
   /proc/net/tcp until their TIME_WAIT entries disappear.
3. Reusing the same four-tuple while it is in TIME_WAIT, 0.1 s and 1.5 s after
   the close (Linux allows reuse on loopback when timestamps are newer, see
   net.ipv4.tcp_tw_reuse).

Run as root: python3 exp_handshake.py > results_handshake.json
"""
import json
import platform
import socket
import statistics
import sys
import time

from capture import Capture

HOST = "127.0.0.1"


def listener(port):
    s = socket.socket()
    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    s.bind((HOST, port))
    s.listen(64)
    return s


def one_conn(srv, port, passive_delay):
    c = socket.socket()
    t0 = time.time()
    c.connect((HOST, port))
    t_conn = time.time()
    s, _ = srv.accept()
    c.sendall(b"q" * 100)
    s.recv(100)
    s.sendall(b"r" * 100)
    c.recv(100)
    c.close()                      # client is the active closer
    s.recv(10)                     # EOF
    if passive_delay:
        time.sleep(passive_delay)
    s.close()
    return t0, t_conn


def summarize_conn(segs, cport, sport):
    mine = [g for g in segs if {g["sport"], g["dport"]} == {cport, sport}]
    def first(pred):
        return next(g for g in mine if pred(g))
    syn = first(lambda g: g["flags"] == "S")
    synack = first(lambda g: g["flags"] == "SA")
    ack3 = first(lambda g: g["flags"] == "A" and g["sport"] == cport and g["t"] > synack["t"])
    fins = [g for g in mine if "F" in g["flags"]]
    close = [g for g in mine if g["t"] >= fins[0]["t"]]
    return {
        "syn_to_synack_us": (synack["t"] - syn["t"]) * 1e6,
        "synack_to_ack_us": (ack3["t"] - synack["t"]) * 1e6,
        "close_segments": [g["flags"] for g in close],
        "close_span_us": (close[-1]["t"] - close[0]["t"]) * 1e6,
    }


def handshake_runs(n=30):
    port = 45021
    srv = listener(port)
    out = {}
    for delay in (0.0, 0.05):
        rows = []
        with Capture([port]) as cap:
            ports = []
            for _ in range(n):
                c_before = set()
                one_conn(srv, port, delay)
            time.sleep(0.1)
        by_client = {}
        for g in cap.segs:
            cp = g["sport"] if g["dport"] == port else g["dport"]
            by_client.setdefault(cp, []).append(g)
        for cp, segs in by_client.items():
            rows.append(summarize_conn(segs, cp, port))
        key = "close_now" if delay == 0 else "close_after_50ms"
        pat = {}
        for r in rows:
            pat[" ".join(r["close_segments"])] = pat.get(" ".join(r["close_segments"]), 0) + 1
        def stats(k):
            v = [r[k] for r in rows]
            return {"median": statistics.median(v), "min": min(v), "max": max(v)}
        out[key] = {
            "connections": len(rows),
            "syn_to_synack_us": stats("syn_to_synack_us"),
            "synack_to_ack_us": stats("synack_to_ack_us"),
            "close_span_us": stats("close_span_us"),
            "close_patterns": pat,
        }
    srv.close()
    return out


def tw_entries(local_ports):
    """TIME_WAIT (state 06) rows in /proc/net/tcp whose local port is in local_ports."""
    found = set()
    with open("/proc/net/tcp") as f:
        next(f)
        for line in f:
            p = line.split()
            lport = int(p[1].split(":")[1], 16)
            if p[3] == "06" and lport in local_ports:
                found.add(lport)
    return found


def time_wait_lifetime(k=3, limit=80.0):
    port = 45022
    srv = listener(port)
    cports, closed_at = [], {}
    for _ in range(k):
        c = socket.socket()
        c.connect((HOST, port))
        s, _ = srv.accept()
        cp = c.getsockname()[1]
        c.close()
        s.recv(10)
        s.close()
        closed_at[cp] = time.monotonic()
        cports.append(cp)
        time.sleep(0.3)
    gone = {}
    seen = tw_entries(set(cports))
    while len(gone) < k and time.monotonic() - min(closed_at.values()) < limit:
        now_set = tw_entries(set(cports))
        now = time.monotonic()
        for cp in cports:
            if cp in seen and cp not in now_set and cp not in gone:
                gone[cp] = now - closed_at[cp]
        seen |= now_set
        time.sleep(0.25)
    srv.close()
    return {"ports_seen_in_time_wait": len(seen), "lifetime_s": sorted(gone.values()), "poll_interval_s": 0.25}


def reuse_tuple(wait):
    port = 45023
    srv = listener(port)
    c = socket.socket()
    c.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    c.bind((HOST, 0))
    cp = c.getsockname()[1]
    c.connect((HOST, port))
    s, _ = srv.accept()
    c.sendall(b"x")
    s.recv(1)
    c.close()
    s.recv(1)
    s.close()
    time.sleep(wait)
    in_tw = cp in tw_entries({cp})
    c2 = socket.socket()
    c2.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    try:
        c2.bind((HOST, cp))
        c2.connect((HOST, port))
        res = "connected"
    except OSError as e:
        res = f"error: {e.strerror}"
    c2.close()
    srv.close()
    return {"wait_s": wait, "old_tuple_in_time_wait": in_tw, "result": res}


def sysctl(name):
    with open("/proc/sys/net/ipv4/" + name) as f:
        return f.read().strip()


if __name__ == "__main__":
    res = {
        "kernel": platform.release(),
        "python": sys.version.split()[0],
        "sysctl": {k: sysctl(k) for k in ("tcp_tw_reuse", "tcp_fin_timeout", "tcp_timestamps", "tcp_congestion_control")},
        "handshake": handshake_runs(),
        "reuse": [reuse_tuple(0.1), reuse_tuple(1.5)],
        "time_wait": time_wait_lifetime(),
    }
    json.dump(res, sys.stdout, indent=1)
