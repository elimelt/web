"""Slot model of sliding-window ARQ on one link: Go-Back-N and Selective Repeat.

Time is counted in frame transmission times (slots). The sender starts at most
one frame per slot; a frame started in slot s reaches the receiver at s + 1 + a,
and the receiver's ACK (of negligible length) reaches the sender a slots later,
at s + 1 + 2a. A transmission's timer fires at s + 1 + T_o. ACKs are never lost.

Loss uses common random numbers: the k-th transmission (k = 0, 1, ...) of frame
`seq` is lost iff loss_u(seed, seq, k) < p. Both protocols therefore see the
same channel, and the UDP harness's shim uses the same function, so a real run
and a model run with the same seed lose the same transmissions.

At each integer time t the model processes, in order: frames arriving at the
receiver, ACKs arriving at the sender, expired timers, then the choice of what
to send in slot t. With W = 1 both protocols are stop-and-wait.

This file is the independent reference for the figure's TypeScript model
(quartz-site/plugins/mdx/src/components/arq-trace/model.ts).
"""

from __future__ import annotations

import heapq
import json
import sys

M32 = 0xFFFFFFFF


def fmix32(h: int) -> int:
    h &= M32
    h ^= h >> 16
    h = (h * 0x85EBCA6B) & M32
    h ^= h >> 13
    h = (h * 0xC2B2AE35) & M32
    h ^= h >> 16
    return h


def loss_u(seed: int, seq: int, k: int) -> float:
    """Uniform in [0, 1) for the k-th transmission of frame seq."""
    h = fmix32((seed * 0x9E3779B1) & M32)
    h = fmix32(h ^ ((seq * 0x85EBCA77) & M32))
    h = fmix32(h ^ ((k * 0xC2B2AE3D + 0x27D4EB2F) & M32))
    return h / 4294967296.0


def simulate(proto: str, W: int, a: int, p: float, seed: int, horizon: int,
             timeout: int | None = None, n_frames: int | None = None):
    """Run `horizon` slots. Returns (sends, delivered_by_slot_end).

    sends: list of (t, seq, k, outcome) where outcome is one of
      'lost'      dropped by the channel
      'new'       accepted by the receiver (first copy to arrive)
      'discard'   arrived intact but outside what the receiver accepts
                  (Go-Back-N: after a gap)
      'dup'       arrived intact, receiver already had it
    delivered: number of frames delivered in order by time `horizon`.
    """
    T_o = 2 * a if timeout is None else timeout
    N = n_frames if n_frames is not None else 10**12
    arrivals: list = []      # heap of (time, order, seq, k)
    acks: list = []          # heap of (time, order, ackvalue)
    order = 0
    sends = []
    send_index = {}          # (seq, k) -> index in sends
    attempts = {}            # seq -> transmissions so far
    last_send = {}           # seq -> slot of latest transmission

    base = 0
    nxt = 0
    # Selective Repeat state
    acked = set()
    retx: list = []          # heap of seqs queued for retransmission
    queued = set()
    # receiver state
    expected = 0             # next in-order frame
    buffered = set()         # SR out-of-order frames held
    delivered_at = []        # slot time at which each in-order delivery happened

    for t in range(horizon + 1):
        # 1. arrivals at the receiver
        while arrivals and arrivals[0][0] <= t:
            _, _, seq, k = heapq.heappop(arrivals)
            idx = send_index[(seq, k)]
            if proto == "gbn":
                if seq == expected:
                    sends[idx][3] = "new"
                    expected += 1
                    delivered_at.append(t)
                elif seq > expected:
                    sends[idx][3] = "discard"
                else:
                    sends[idx][3] = "dup"
                ackv = expected  # cumulative: next frame expected
            else:
                if seq < expected or seq in buffered:
                    sends[idx][3] = "dup"
                else:
                    sends[idx][3] = "new"
                    buffered.add(seq)
                    while expected in buffered:
                        buffered.discard(expected)
                        expected += 1
                        delivered_at.append(t)
                ackv = seq  # individual ACK of this frame
            order += 1
            heapq.heappush(acks, (t + a, order, ackv))
        if t == horizon:
            break
        # 2. ACKs at the sender
        while acks and acks[0][0] <= t:
            _, _, ackv = heapq.heappop(acks)
            if proto == "gbn":
                if ackv > base:
                    base = ackv
                    if nxt < base:
                        nxt = base
            else:
                if ackv >= base:
                    acked.add(ackv)
                while base in acked:
                    acked.discard(base)
                    base += 1
        # 3. timers
        if proto == "gbn":
            if base < nxt and t >= last_send[base] + 1 + T_o:
                nxt = base  # go back
        else:
            for seq in range(base, nxt):
                if seq in acked or seq in queued:
                    continue
                if t >= last_send[seq] + 1 + T_o:
                    heapq.heappush(retx, seq)
                    queued.add(seq)
        # 4. transmit in slot t
        seq = None
        if proto == "gbn":
            if nxt < base + W and nxt < N:
                seq = nxt
                nxt += 1
        else:
            while retx:
                s = heapq.heappop(retx)
                queued.discard(s)
                if s >= base and s not in acked:
                    seq = s
                    break
            if seq is None and nxt < base + W and nxt < N:
                seq = nxt
                nxt += 1
        if seq is not None:
            k = attempts.get(seq, 0)
            attempts[seq] = k + 1
            last_send[seq] = t
            lost = loss_u(seed, seq, k) < p
            send_index[(seq, k)] = len(sends)
            sends.append([t, seq, k, "lost" if lost else "pending"])
            if not lost:
                order += 1
                heapq.heappush(arrivals, (t + 1 + a, order, seq, k))
    return sends, delivered_at


def closed_form(proto: str, W: int, a: int, p: float, timeout: int | None = None) -> float:
    """Long-run efficiency (delivered frames per slot) from the textbook
    analysis, generalized to a timer of T_o slots after the frame ends.
    R = 1 + 2a is the round trip and K = 1 + T_o the slots from the start of a
    lost transmission to the start of its retransmission."""
    T_o = 2 * a if timeout is None else timeout
    R = 1 + 2 * a
    K = 1 + T_o
    if W == 1:
        return (1 - p) / ((1 - p) * R + p * K)
    if proto == "gbn":
        if W >= K:
            return (1 - p) / (1 - p + K * p)
        return min(1.0, W / R) * (1 - p) / (1 - p + W * p)
    return min(1.0, W / R) * (1 - p)


def efficiency(proto, W, a, p, seed, horizon, timeout=None):
    _, delivered = simulate(proto, W, a, p, seed, horizon, timeout)
    return len(delivered) / horizon


if __name__ == "__main__":
    # quick self-check against the closed forms
    for proto in ("gbn", "sr"):
        for W in (1, 4, 12, 32):
            for p in (0.0, 0.05, 0.2):
                e = efficiency(proto, W, 4, p, 1, 100_000, timeout=10)
                c = closed_form(proto, W, 4, p, timeout=10)
                print(f"{proto} W={W:2d} p={p:.2f} sim={e:.4f} closed={c:.4f}", file=sys.stderr)
    json.dump({"ok": True}, sys.stdout)
