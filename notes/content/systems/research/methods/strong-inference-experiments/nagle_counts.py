"""What the kernel counted while 200 requests ran, three runs a case.
Reads Linux's TCP counters and no clock, so a busy machine doesn't matter:
    python3 nagle_counts.py > nagle_counts.json
The counters belong to the whole machine; other traffic adds to them."""
import json, platform, socket, threading
from stall import answer, ask, pair

TIMES = 200
HALF = b"x" * 100
TCP = socket.IPPROTO_TCP


def counters():
    seen = {}
    for name in ("/proc/net/netstat", "/proc/net/snmp"):
        lines = open(name).read().splitlines()
        for keys, values in zip(lines[::2], lines[1::2]):
            seen.update(zip(keys.split()[1:], values.split()[1:]))
    return int(seen["DelayedACKs"]), int(seen["RetransSegs"])


def pieces(*parts, reply_each=False):
    def client(conn):
        for _ in range(TIMES):
            for p in parts:
                conn.sendall(b"x" * p)
                if reply_each:
                    conn.recv(100)
            if not reply_each:
                conn.recv(100)
    return client


def halves(conn):
    for _ in range(TIMES):
        ask(conn, HALF, HALF)


def halves_two_replies(conn):
    """The unchanged client, reading until both replies are in."""
    for _ in range(TIMES):
        conn.sendall(HALF)
        conn.sendall(HALF)
        got = 0
        while got < 20:
            got += len(conn.recv(100))


def quick(conn):
    conn.setsockopt(TCP, socket.TCP_QUICKACK, 1)


CASES = {
    "again": dict(client=halves),
    "one-write": dict(client=pieces(200)),
    "four-writes": dict(client=pieces(50, 50, 50, 50)),
    "nodelay": dict(client=halves, nodelay=1),
    "quickack": dict(client=halves, on_read=quick),
    "quickack-once": dict(client=halves, at_start=quick),
    "server-replies-to-each-half": dict(client=halves_two_replies, size=100),
    "reply-to-each-half": dict(client=pieces(100, 100, reply_each=True), size=100),
}


def run(client, nodelay=0, at_start=None, size=200, on_read=lambda conn: None):
    c, s = pair()
    c.setsockopt(TCP, socket.TCP_NODELAY, nodelay)
    if at_start:
        at_start(s)
    t = threading.Thread(target=answer, args=(s, size, on_read))
    t.start()
    before = counters()
    client(c)
    after = counters()
    c.close()
    t.join()
    s.close()
    return [b - a for a, b in zip(before, after)]


if __name__ == "__main__":
    out = {"kernel": platform.release(), "requests": TIMES, "cases": {}}
    for name, how in CASES.items():
        runs = [run(**how) for _ in range(3)]
        out["cases"][name] = {
            "delayed_acks": [r[0] for r in runs],
            "retransmissions": [r[1] for r in runs],
        }
    print(json.dumps(out, indent=1))
