"""Go-Back-N, Selective Repeat and stop-and-wait over real UDP sockets.

Three processes on the loopback interface:

  sender    owns the link: a 1000-byte frame occupies it for one slot
            (SLOT_MS milliseconds, 2 by default), so the link rate is 1000
            bytes per slot; the next frame starts as soon as the link is free
            and the window allows; each transmission's timer expires 1 + T_o
            slots after it started
  shim      one UDP socket on 127.0.0.1:PORT; it delays each frame by
            1 + a slots (transmission plus propagation) and each ACK by a
            slots, and drops the k-th transmission of frame seq when
            arq_model.loss_u(seed, seq, k) < p (the same draws as the model)
  receiver  accepts, buffers (Selective Repeat) or discards (Go-Back-N) and
            ACKs every frame; verifies each payload

Usage (each role is started by run_sweep.py):
  python3 udp_arq.py shim     PORT a_slots p seed
  python3 udp_arq.py receiver PORT proto W N out.json
  python3 udp_arq.py sender   PORT proto W N timeout_slots out.json
"""

from __future__ import annotations

import heapq
import json
import os
import select
import socket
import struct
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from arq_model import loss_u  # noqa: E402

SLOT_MS = float(os.environ.get("ARQ_SLOT_MS", "2"))
SLOT = SLOT_MS / 1000.0
PAYLOAD = 1000
# message: type (B), seq (I), attempt (H); type 1 data, 2 ack, 3 hello-sender, 4 hello-receiver
HDR = struct.Struct("!BIH")


def now() -> float:
    return time.clock_gettime(time.CLOCK_MONOTONIC)


def payload_for(seq: int) -> bytes:
    b = seq.to_bytes(4, "big")
    return (b * (PAYLOAD // 4))[:PAYLOAD]


def run_shim(port: int, a: int, p: float, seed: int) -> None:
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 1 << 22)
    sock.bind(("127.0.0.1", port))
    sender = receiver = None
    attempts: dict[int, int] = {}
    pending: list = []  # (due, order, msg, dest)
    order = 0
    dropped = forwarded = 0
    while True:
        timeout = None
        if pending:
            timeout = max(0.0, pending[0][0] - now())
        r, _, _ = select.select([sock], [], [], timeout)
        if r:
            while True:
                try:
                    msg, addr = sock.recvfrom(4096)
                except BlockingIOError:
                    break
                sock.setblocking(False)
                kind, seq, k = HDR.unpack_from(msg)
                t = now()
                if kind == 3:
                    sender = addr
                elif kind == 4:
                    receiver = addr
                elif kind == 1:
                    n = attempts.get(seq, 0)
                    attempts[seq] = n + 1
                    if loss_u(seed, seq, n) < p:
                        dropped += 1
                    else:
                        order += 1
                        heapq.heappush(pending, (t + (1 + a) * SLOT, order, msg, "r"))
                elif kind == 2:
                    order += 1
                    heapq.heappush(pending, (t + a * SLOT, order, msg, "s"))
            sock.setblocking(True)
        t = now()
        while pending and pending[0][0] <= t:
            _, _, msg, dest = heapq.heappop(pending)
            addr = receiver if dest == "r" else sender
            if addr is not None:
                sock.sendto(msg, addr)
                forwarded += 1


def run_receiver(port: int, proto: str, W: int, N: int, out: str) -> None:
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 1 << 22)
    sock.bind(("127.0.0.1", 0))
    shim = ("127.0.0.1", port)
    sock.sendto(HDR.pack(4, 0, 0), shim)
    expected = 0
    buffered: set[int] = set()
    discards = dups = bad = 0
    first = last = None
    wrote = False
    while True:
        msg, _ = sock.recvfrom(4096)
        t = now()
        kind, seq, k = HDR.unpack_from(msg)
        if kind != 1:
            continue
        if msg[HDR.size:] != payload_for(seq):
            bad += 1
            continue
        if first is None:
            first = t
        if proto == "gbn":
            if seq == expected:
                expected += 1
                last = t
            elif seq > expected:
                discards += 1
            else:
                dups += 1
            ackv = expected
        else:
            if seq < expected or seq in buffered or seq >= expected + W:
                dups += 1
            else:
                buffered.add(seq)
                while expected in buffered:
                    buffered.discard(expected)
                    expected += 1
                    last = t
            ackv = seq
        sock.sendto(HDR.pack(2, ackv, k) + struct.pack("!I", seq), shim)
        if expected >= N and not wrote:
            with open(out, "w") as f:
                json.dump({"first_arrival": first, "last_delivery": last, "delivered": expected,
                           "discards": discards, "dups": dups, "bad": bad}, f)
            wrote = True


def run_sender(port: int, proto: str, W: int, N: int, T_o: int, out: str) -> None:
    """Event-driven sender. The link carries one frame per SLOT: a frame may
    start once the previous one has finished and the window allows it. ACKs
    are handled as soon as they arrive, and each transmission's timer expires
    (1 + T_o) slots after the transmission started."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 1 << 22)
    sock.bind(("127.0.0.1", 0))
    shim = ("127.0.0.1", port)
    sock.sendto(HDR.pack(3, 0, 0), shim)
    time.sleep(0.2)  # let the receiver's hello reach the shim
    sock.setblocking(False)
    payloads = [payload_for(i) for i in range(N)]
    base = nxt = 0
    acked: set[int] = set()
    retx: list = []
    queued: set[int] = set()
    attempts: dict[int, int] = {}
    expiry: dict[int, float] = {}     # seq -> timer expiry of its latest transmission
    send_time: dict[tuple, float] = {}
    rtts: list[float] = []
    sends = 0
    t0 = now()
    link_free = t0
    INF = float("inf")

    def drain_acks() -> None:
        nonlocal base, nxt
        while True:
            try:
                msg = sock.recv(64)
            except BlockingIOError:
                return
            kind, ackv, k = HDR.unpack_from(msg)
            if kind != 2:
                continue
            ta = now()
            (arrived,) = struct.unpack_from("!I", msg, HDR.size)
            st = send_time.get((arrived, k))
            if st is not None:
                rtts.append((ta - st) / SLOT)
            if proto == "gbn":
                if ackv > base:
                    base = ackv
                    nxt = max(nxt, base)
            elif ackv >= base:
                acked.add(ackv)
                while base in acked:
                    acked.discard(base)
                    base += 1

    def check_timers(t: float) -> None:
        nonlocal nxt
        if proto == "gbn":
            if base < nxt and t >= expiry[base]:
                nxt = base
        else:
            for s in range(base, nxt):
                if s not in acked and s not in queued and t >= expiry[s]:
                    heapq.heappush(retx, s)
                    queued.add(s)

    def pick() -> int | None:
        nonlocal nxt
        if proto == "gbn":
            if nxt < base + W and nxt < N:
                nxt += 1
                return nxt - 1
            return None
        while retx:
            s = heapq.heappop(retx)
            queued.discard(s)
            if s >= base and s not in acked:
                return s
        if nxt < base + W and nxt < N:
            nxt += 1
            return nxt - 1
        return None

    def ready() -> bool:
        if proto == "gbn":
            return nxt < base + W and nxt < N
        return bool(retx) or (nxt < base + W and nxt < N)

    while base < N:
        drain_acks()
        t = now()
        check_timers(t)
        if base >= N:
            break
        if t >= link_free and ready():
            seq = pick()
            if seq is not None:
                k = attempts.get(seq, 0)
                attempts[seq] = k + 1
                send_time[(seq, k)] = t
                expiry[seq] = t + (1 + T_o) * SLOT
                sock.sendto(HDR.pack(1, seq, k) + payloads[seq], shim)
                sends += 1
                link_free = t + SLOT
                continue
        # wait for the next event: the link becoming free, a timer, or an ACK
        nxt_event = INF
        if ready():
            nxt_event = link_free
        if proto == "gbn":
            if base < nxt:
                nxt_event = min(nxt_event, expiry[base])
        else:
            for s in range(base, nxt):
                if s not in acked and s not in queued:
                    nxt_event = min(nxt_event, expiry[s])
        d = nxt_event - now()
        if d > 0.0004:
            select.select([sock], [], [], d - 0.0003)
        elif d > 0:
            pass  # spin: loop polls the socket until the event time
    t_end = now()
    rtts.sort()
    q = lambda f: rtts[min(len(rtts) - 1, int(f * len(rtts)))] if rtts else None
    with open(out, "w") as f:
        json.dump({"t0": t0, "t_end": t_end, "sends": sends,
                   "rtt_p50": q(0.5), "rtt_p99": q(0.99), "rtt_max": rtts[-1] if rtts else None,
                   "rtt_samples": len(rtts)}, f)


if __name__ == "__main__":
    role = sys.argv[1]
    if role == "shim":
        run_shim(int(sys.argv[2]), int(sys.argv[3]), float(sys.argv[4]), int(sys.argv[5]))
    elif role == "receiver":
        run_receiver(int(sys.argv[2]), sys.argv[3], int(sys.argv[4]), int(sys.argv[5]), sys.argv[6])
    elif role == "sender":
        run_sender(int(sys.argv[2]), sys.argv[3], int(sys.argv[4]), int(sys.argv[5]), int(sys.argv[6]), sys.argv[7])
    else:
        raise SystemExit(__doc__)
