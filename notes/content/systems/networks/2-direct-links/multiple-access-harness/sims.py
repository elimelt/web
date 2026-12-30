"""Simulators and closed forms for the multiple-access note.

Three channel models, each with the analytic result it is checked against:

- ALOHA (pure and slotted) under the infinite-population Poisson model,
  against Abramson's S = G e^{-2G} and Roberts' S = G e^{-G}.
- Classic 10 Mb/s Ethernet: N saturated stations running 1-persistent
  CSMA/CD with truncated binary exponential backoff (IEEE 802.3 parameters),
  against Metcalfe and Boggs' (1976) contention model and the measurements of
  Boggs, Mogul and Kent (1988).
- 802.11 DCF (CSMA/CA) with N saturated stations, against Bianchi's (2000)
  saturation-throughput fixed point.

Only numpy is needed. Every simulator takes a numpy Generator so runs repeat.
"""

from __future__ import annotations

import math

import numpy as np

# ---------------------------------------------------------------------------
# ALOHA
# ---------------------------------------------------------------------------


def aloha_closed(mode: str, G: float) -> float:
    """Throughput per frame time at offered load G (frames per frame time)."""
    return G * math.exp(-2 * G) if mode == "pure" else G * math.exp(-G)


def aloha_sim(mode: str, G: float, frames: int, rng: np.random.Generator) -> float:
    """Simulated throughput over `frames` frame times.

    Every transmission attempt (new or retried) is a point of a Poisson
    process of rate G, the standard infinite-population model. Pure ALOHA:
    a frame sent at t succeeds iff no other attempt starts in (t-1, t+1).
    Slotted ALOHA: a slot succeeds iff exactly one attempt falls in it.
    """
    if mode == "slotted":
        counts = rng.poisson(G, size=frames)
        return float(np.count_nonzero(counts == 1)) / frames
    n = rng.poisson(G * frames)
    t = np.sort(rng.uniform(0.0, frames, size=n))
    if n == 0:
        return 0.0
    gaps = np.diff(t)
    left = np.concatenate(([np.inf], gaps))
    right = np.concatenate((gaps, [np.inf]))
    ok = (left >= 1.0) & (right >= 1.0)
    # Ignore edge effects by counting only frames that start inside [1, frames-1).
    inner = (t >= 1.0) & (t < frames - 1.0)
    return float(np.count_nonzero(ok & inner)) / (frames - 2.0)


# ---------------------------------------------------------------------------
# Classic Ethernet: 1-persistent CSMA/CD with truncated BEB
# ---------------------------------------------------------------------------

SLOT_BITS = 512  # slotTime, 51.2 us at 10 Mb/s
IFG_BITS = 96  # interframe gap
PREAMBLE_BITS = 64  # preamble + start-of-frame delimiter
JAM_BITS = 32
BACKOFF_LIMIT = 10  # exponent is capped at 10, so at most 1023 slots
ATTEMPT_LIMIT = 16  # a frame is discarded after 16 attempts


def frame_slots(frame_bytes: int) -> float:
    """Channel time of one frame (preamble + frame + gap) in slot times."""
    return (PREAMBLE_BITS + 8 * frame_bytes + IFG_BITS) / SLOT_BITS


CABLES = {
    # vulnerable window a (one-way propagation, slots) and channel time of a
    # collision c (slots, including the gap that follows it).
    # long: the worst case the 51.2 us slot was sized for, a full slot wasted.
    "long": {"a": 0.5, "c": 1.0 + IFG_BITS / SLOT_BITS},
    # short: a few metres of cable; colliding stations still send at least the
    # preamble and the 32-bit jam before stopping.
    "short": {"a": 0.005, "c": (PREAMBLE_BITS + JAM_BITS + IFG_BITS) / SLOT_BITS},
    # figure: the costs of the note's second figure, one slot for a collision.
    "figure": {"a": 0.5, "c": 1.0},
}


def ethernet_sim(n: int, frame_bytes: int, cable: str, slots: float, rng: np.random.Generator):
    """N saturated stations on one collision domain for `slots` slot times.

    Returns (efficiency, successes per station, winner sequence, drops).
    Efficiency is the fraction of channel time spent on successful frames
    (preamble and gap included), i.e. relative to the zero-contention maximum.

    Backoff timers run in real time, as in 802.3: a station whose timer
    expires while the channel is busy defers and transmits as soon as the
    channel goes idle (1-persistence). Two transmissions collide when they
    start within the vulnerable window a of each other.
    """
    a = CABLES[cable]["a"]
    c = CABLES[cable]["c"]
    L = frame_slots(frame_bytes)
    ready = np.zeros(n)  # earliest time each station may start its frame
    ncoll = np.zeros(n, dtype=np.int64)
    now = 0.0
    busy_ok = 0.0
    wins = np.zeros(n, dtype=np.int64)
    seq: list[int] = []
    drops = 0
    while now < slots:
        start = max(now, float(ready.min()))
        eff = np.maximum(ready, now)
        tx = np.flatnonzero(eff < start + a)
        if tx.size == 1:
            i = int(tx[0])
            now = start + L
            busy_ok += L
            wins[i] += 1
            seq.append(i)
            ncoll[i] = 0
            ready[i] = now
            continue
        end = start + c
        now = end
        for i in tx:
            ncoll[i] += 1
            if ncoll[i] >= ATTEMPT_LIMIT:
                drops += 1
                ncoll[i] = 0
                ready[i] = end
            else:
                k = 1 << min(int(ncoll[i]), BACKOFF_LIMIT)
                ready[i] = end + int(rng.integers(0, k))
    return busy_ok / now, wins, seq, drops


def metcalfe_boggs(q: int, frame_bytes: int, contention_slot: float = 1.0) -> float:
    """Metcalfe and Boggs (1976): each of Q queued stations transmits in a
    contention slot with probability 1/Q. A = (1-1/Q)^(Q-1) is the chance one
    succeeds, W = (1-A)/A the mean wasted slots, E = P/(P + W T)."""
    if q == 1:
        return 1.0
    A = (1 - 1 / q) ** (q - 1)
    W = (1 - A) / A
    P = frame_slots(frame_bytes)
    return P / (P + W * contention_slot)


def run_lengths(seq: list[int]) -> np.ndarray:
    """Lengths of maximal runs of consecutive successes by the same station."""
    if not seq:
        return np.zeros(0, dtype=np.int64)
    s = np.asarray(seq)
    cut = np.flatnonzero(np.diff(s) != 0) + 1
    edges = np.concatenate(([0], cut, [s.size]))
    return np.diff(edges)


# ---------------------------------------------------------------------------
# 802.11 DCF (CSMA/CA) under saturation
# ---------------------------------------------------------------------------


def ofdm_ppdu_us(psdu_bytes: int, mbps: float) -> float:
    """Duration of an 802.11a OFDM PPDU: 16 us preamble + 4 us SIGNAL + data
    symbols of 4 us carrying 16 SERVICE bits, the PSDU and 6 tail bits."""
    bits_per_symbol = mbps * 4
    symbols = math.ceil((16 + 8 * psdu_bytes + 6) / bits_per_symbol)
    return 20.0 + 4.0 * symbols


def dcf_params(payload_bytes: int = 1500, rate: float = 54.0, ack_rate: float = 24.0):
    """802.11a timing, basic access (no RTS/CTS)."""
    slot, sifs = 9.0, 16.0
    difs = sifs + 2 * slot
    mpdu = payload_bytes + 28  # 24-byte MAC header + 4-byte FCS
    data = ofdm_ppdu_us(mpdu, rate)
    ack = ofdm_ppdu_us(14, ack_rate)
    return {
        "slot": slot,
        "W": 16,  # CWmin + 1 (aCWmin = 15)
        "m": 6,  # 16 * 2^6 = 1024 = aCWmax + 1
        "Ts": data + sifs + ack + difs,
        "Tc": data + difs,
        "payload_us": 8 * payload_bytes / rate,
        "rate": rate,
    }


def bianchi(n: int, p: dict) -> dict:
    """Bianchi (2000) fixed point: tau(p) and p = 1 - (1 - tau)^(n-1),
    solved by bisection on p, then the normalized saturation throughput."""
    W, m = p["W"], p["m"]

    def tau_of(pc: float) -> float:
        if abs(1 - 2 * pc) < 1e-12:
            pc += 1e-9
        num = 2 * (1 - 2 * pc)
        den = (1 - 2 * pc) * (W + 1) + pc * W * (1 - (2 * pc) ** m)
        return num / den

    lo, hi = 0.0, 1.0
    for _ in range(200):
        mid = (lo + hi) / 2
        f = 1 - (1 - tau_of(mid)) ** (n - 1) - mid
        if f > 0:
            lo = mid
        else:
            hi = mid
    pc = (lo + hi) / 2
    tau = tau_of(pc)
    ptr = 1 - (1 - tau) ** n
    ps = n * tau * (1 - tau) ** (n - 1) / ptr
    denom = (1 - ptr) * p["slot"] + ptr * ps * p["Ts"] + ptr * (1 - ps) * p["Tc"]
    S = ps * ptr * p["payload_us"] / denom
    return {"tau": tau, "p": pc, "S": S, "mbps": S * p["rate"]}


def dcf_sim(n: int, p: dict, attempts: int, rng: np.random.Generator) -> dict:
    """Saturated DCF: counters fall by one per idle slot and freeze while the
    channel is busy; a station whose counter reaches zero transmits. After a
    collision the contention window doubles up to W 2^m; after a success it
    returns to W. No retry limit, as in Bianchi's model."""
    W, m = p["W"], p["m"]
    stage = np.zeros(n, dtype=np.int64)
    ctr = rng.integers(0, W, size=n)
    t = 0.0
    payload = 0.0
    tx_total = 0
    coll_tx = 0
    for _ in range(attempts):
        k = int(ctr.min())
        t += k * p["slot"]
        ctr -= k
        tx = np.flatnonzero(ctr == 0)
        tx_total += tx.size
        if tx.size == 1:
            t += p["Ts"]
            payload += p["payload_us"]
            stage[tx] = 0
        else:
            t += p["Tc"]
            coll_tx += tx.size
            stage[tx] = np.minimum(stage[tx] + 1, m)
        ctr[tx] = rng.integers(0, W << stage[tx])
        # The transmitting station's own new counter starts after the busy
        # period; the others keep their frozen values.
    return {"S": payload / t, "mbps": payload / t * p["rate"], "p": coll_tx / tx_total}


# ---------------------------------------------------------------------------
# Unslotted CSMA, infinite population (Kleinrock and Tobagi 1975)
# ---------------------------------------------------------------------------


def csma_closed(kind: str, G: float, a: float) -> float:
    """Kleinrock and Tobagi's throughput for unslotted CSMA with normalized
    propagation delay a (propagation time / frame time)."""
    if kind == "nonpersistent":
        return G * math.exp(-a * G) / (G * (1 + 2 * a) + math.exp(-a * G))
    # 1-persistent
    num = G * (1 + G + a * G * (1 + G + a * G / 2)) * math.exp(-G * (1 + 2 * a))
    den = G * (1 + 2 * a) - (1 - math.exp(-a * G)) + (1 + a * G) * math.exp(-G * (1 + a))
    return num / den


def csma_sim(kind: str, G: float, a: float, frames: int, rng: np.random.Generator) -> float:
    """Attempts arrive as a Poisson process of rate G per frame time. An
    attempt that senses an idle channel transmits; one that arrives within a
    of a transmission's start does not yet sense it and transmits too, which
    makes a collision. Frames last one frame time (no collision detection);
    the channel sounds idle again a after the last frame ends.
    Non-persistent: an attempt that senses a busy channel is dropped (in this
    model its retry is just another point of the Poisson process).
    1-persistent: it waits and transmits the moment the channel sounds idle.
    """
    arr = np.cumsum(rng.exponential(1 / G, size=int(G * frames * 1.2) + 100))
    arr = arr[arr < frames]
    i = 0
    n = arr.size
    t = 0.0
    ok = 0
    waiting = 0
    while True:
        if waiting:
            s, k = t, waiting
        else:
            if i >= n:
                break
            s, k = arr[i], 1
            i += 1
        last = s
        while i < n and arr[i] < s + a:
            last = arr[i]
            k += 1
            i += 1
        end = last + 1 + a  # channel sounds idle again
        if k == 1:
            ok += 1
        busy_arrivals = 0
        while i < n and arr[i] < end:
            busy_arrivals += 1
            i += 1
        waiting = busy_arrivals if kind == "1persistent" else 0
        t = end
        if t >= frames:
            break
    return ok / frames
