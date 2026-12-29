"""A slow, long wire between two veth devices, in user space.

This kernel has no netem, so each frame that arrives on one device waits its
turn on a link of --rate bit/s, then for --delay seconds, and is sent out of
the other device. The client's data segments whose first byte is listed in
--drop vanish the first time they pass, and only then.

  python3 wire.py west east --rate 8e6 --delay 0.020 --drop 7001,16001
"""
import argparse
import heapq
import select
import socket
import struct
import time

ETH_P_ALL = 0x0003
OUTGOING = 4

p = argparse.ArgumentParser()
p.add_argument("client_side")
p.add_argument("server_side")
p.add_argument("--rate", type=float, default=8e6)
p.add_argument("--delay", type=float, default=0.020)
p.add_argument("--drop", default="")
a = p.parse_args()
drop = {int(x) for x in a.drop.split(",") if x}


def port(dev):
    s = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(ETH_P_ALL))
    s.bind((dev, 0))
    return s


west, east = port(a.client_side), port(a.server_side)
free = {west: 0.0, east: 0.0}  # when each direction's link is idle again
waiting = []  # (time due, order, socket to send on, frame)
isn, order = None, 0


def lost(frame):
    """True once for each listed first byte, counted from the client's ISN."""
    global isn
    if struct.unpack("!H", frame[12:14])[0] != 0x0800 or frame[23] != 6:
        return False
    ihl = (frame[14] & 15) * 4
    total = struct.unpack("!H", frame[16:18])[0]
    tcp = frame[14 + ihl:]
    seq, flags = struct.unpack("!I", tcp[4:8])[0], tcp[13]
    if flags & 2:
        isn = seq
        return False
    first = (seq - isn) % 2**32
    if total - ihl - (tcp[12] >> 4) * 4 and first in drop:
        drop.discard(first)
        return True
    return False


print("ready", flush=True)
while True:
    wait = max(0, waiting[0][0] - time.monotonic()) if waiting else None
    for s in select.select([west, east], [], [], wait)[0]:
        frame, addr = s.recvfrom(65535)
        if addr[2] == OUTGOING or (s is west and lost(frame)):
            continue
        now = time.monotonic()
        free[s] = max(now, free[s]) + len(frame) * 8 / a.rate
        order += 1
        heapq.heappush(waiting, (free[s] + a.delay, order, east if s is west else west, frame))
    while waiting and waiting[0][0] <= time.monotonic():
        _, _, out, frame = heapq.heappop(waiting)
        out.send(frame)
