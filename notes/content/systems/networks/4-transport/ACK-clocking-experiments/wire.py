"""A path with one slow link in the middle, played in user space between two veth devices.

Each frame waits its turn on a fast link, then on the slow one, then on a
second fast one, and is held for the propagation delay of each. Acknowledgements
come back over the same three links. The queue before the slow link has no
limit. Times are those of the page's figure: an empty path takes 12 ms there
and back for a full packet. The loop spins, so it needs a CPU of its own.

  python3 wire.py west east [--halve-at 0.3] [--hold-at 0.3 --hold 0.006]

--halve-at S   the slow link drops to half its rate S seconds after the first data
--hold-at S    acknowledgements that reach the first router from S on wait there
--hold H       until S + H, and then all go on together
"""
import argparse
import heapq
import socket
import time

FAST, SLOW = 50e6, 10e6  # bit/s
D_FAST, D_SLOW = 0.9e-3, 3.3376e-3  # propagation delay of each link, one way

p = argparse.ArgumentParser()
p.add_argument("west")
p.add_argument("east")
p.add_argument("--halve-at", type=float, default=1e9)
p.add_argument("--hold-at", type=float, default=1e9)
p.add_argument("--hold", type=float, default=0.006)
a = p.parse_args()


def port(dev):
    s = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(3))
    s.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 8 << 20)
    s.bind((dev, 0))
    s.setblocking(False)
    return s


west, east = port(a.west), port(a.east)
free = {}  # (direction, link) -> when it is idle again
start = None  # when the first data packet came in


def link(key, t, bits, rate, delay):
    free[key] = max(t, free.get(key, 0)) + bits / rate
    return free[key] + delay


def slow_rate(t):
    return SLOW / 2 if start is not None and t - start >= a.halve_at else SLOW


waiting, order = [], 0
print("ready", flush=True)
while True:
    for s in (west, east):
        try:
            frame, addr = s.recvfrom(65535)
        except BlockingIOError:
            continue
        if addr[2] == socket.PACKET_OUTGOING:
            continue
        now = time.monotonic()
        bits = (len(frame) - 14) * 8  # the IP packet
        if s is west and bits > 8000 and start is None:
            start = now
        t = link((s, 1), now, bits, FAST, D_FAST)
        t = link((s, 2), t, bits, slow_rate(t), D_SLOW)
        if s is east and start is not None and a.hold_at <= t - start < a.hold_at + a.hold:
            t = start + a.hold_at + a.hold
        t = link((s, 3), t, bits, FAST, D_FAST)
        order += 1
        heapq.heappush(waiting, (t, order, east if s is west else west, frame))
    while waiting and waiting[0][0] <= time.monotonic():
        _, _, out, frame = heapq.heappop(waiting)
        out.send(frame)
