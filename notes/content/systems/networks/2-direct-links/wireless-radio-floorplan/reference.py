"""Independent reference for the RadioFloorplan figure.

A second implementation, written from the rules below rather than ported
line by line, of the figure's unit-disk radio model and its three slotted MAC
protocols. It replays the same seeds (the same mulberry32 generator, drawing
in the same order) and writes the delivered-frame counts to sims.json; the
figure's tests require an exact match.

Rules. Radios within RANGE meters hear each other. In a slot, a node decodes
a frame when it is not transmitting and exactly one radio in range is. Every
sender is saturated. Each slot, flows are visited in index order; a sender
that may contend draws u from the generator and starts when u < p.

- csma: may contend when idle and no energy was sensed in the previous slot
  (its own transmission counts). Sends DATA (8 slots). A frame is delivered
  when its receiver decodes all 8 slots.
- maca (Karn 1990): no carrier sense; may contend when its NAV has cleared.
  Sends RTS; the receiver answers CTS in the next slot if its NAV is clear
  and it is not about to transmit; on decoding the CTS the sender sends DATA
  in the following slots. Overhearing RTS defers through the CTS slot,
  overhearing CTS defers through the data. No acknowledgments.
- dcf (802.11 with RTS/CTS): carrier sense and NAV. After DATA the receiver
  sends ACK in the next slot if it decoded the frame; a sender without an
  ACK resends the same frame. Overheard RTS sets the NAV through the ACK,
  CTS through the ACK, DATA through the ACK.
A CTS or ACK that does not arrive in its slot returns the sender to
contention. Only new frames count as delivered.

    python3 reference.py > sims.json
"""
import json
import math
import random

RANGE = 15
DATA = 8
P = 0.1


def mulberry32(seed):
    a = seed & 0xFFFFFFFF

    def imul(x, y):
        return (x * y) & 0xFFFFFFFF

    def nxt():
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF
        t = imul(a ^ (a >> 15), 1 | a)
        t = ((t + imul(t ^ (t >> 7), 61 | t)) & 0xFFFFFFFF) ^ t
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296

    return nxt


def sim(nodes, flows, protocol, slots, seed, p=P):
    n_nodes = len(nodes)
    near = [[i != j and math.hypot(a[0] - b[0], a[1] - b[1]) <= RANGE for j, b in enumerate(nodes)] for i, a in enumerate(nodes)]
    rand = mulberry32(seed)
    # frames[node][slot] = frame dict; a frame occupies consecutive slots.
    frames = [dict() for _ in range(n_nodes)]
    nav = [0] * n_nodes
    state = ["contend"] * len(flows)
    expect = [None] * len(flows)  # (type, slot)
    seq = [0] * len(flows)
    bad = [False] * len(flows)
    last = [-1] * len(flows)
    got = [0] * len(flows)
    sensed = [False] * n_nodes

    def put(node, kind, to, flow, start, length):
        fr = {"kind": kind, "src": node, "dst": to, "flow": flow, "start": start, "end": start + length - 1}
        for k in range(start, start + length):
            frames[node][k] = fr

    for t in range(slots):
        for f, (s, r) in enumerate(flows):
            if state[f] != "contend" or t in frames[s]:
                continue
            if protocol in ("csma", "dcf") and sensed[s]:
                continue
            if protocol in ("maca", "dcf") and nav[s] > t:
                continue
            if rand() >= p:
                continue
            if protocol == "csma":
                put(s, "DATA", r, f, t, DATA)
                state[f] = "data"
            else:
                put(s, "RTS", r, f, t, 1)
                state[f], expect[f] = "wait", ("CTS", t + 1)

        on_air = [frames[n].get(t) for n in range(n_nodes)]
        heard = []
        energy = []
        for n in range(n_nodes):
            senders = [m for m in range(n_nodes) if near[n][m] and on_air[m] is not None]
            energy.append(bool(senders) or on_air[n] is not None)
            heard.append(on_air[senders[0]] if on_air[n] is None and len(senders) == 1 else None)

        for f, (s, r) in enumerate(flows):
            fr = on_air[s]
            if fr is None or fr["kind"] != "DATA":
                continue
            if t == fr["start"]:
                bad[f] = False
            if heard[r] is not fr:
                bad[f] = True
            if t != fr["end"]:
                continue
            if not bad[f]:
                if seq[f] > last[f]:
                    last[f] = seq[f]
                    got[f] += 1
                if protocol == "dcf" and (t + 1) not in frames[r]:
                    put(r, "ACK", s, f, t + 1, 1)
            if protocol == "dcf":
                state[f], expect[f] = "wait", ("ACK", t + 1)
            else:
                state[f] = "contend"
                seq[f] += 1

        for n in range(n_nodes):
            fr = heard[n]
            if fr is None:
                continue
            f = fr["flow"]
            if fr["dst"] == n:
                if fr["kind"] == "RTS":
                    if nav[n] <= t + 1 and (t + 1) not in frames[n]:
                        put(n, "CTS", fr["src"], f, t + 1, 1)
                elif fr["kind"] == "CTS" and state[f] == "wait" and expect[f] == ("CTS", t):
                    put(n, "DATA", fr["src"], f, t + 1, DATA)
                    state[f], expect[f] = "data", None
                elif fr["kind"] == "ACK" and state[f] == "wait" and expect[f] == ("ACK", t):
                    state[f], expect[f] = "contend", None
                    seq[f] += 1
            elif protocol == "dcf":
                clear = {"RTS": t + DATA + 3, "CTS": t + DATA + 2, "DATA": fr["end"] + 2}.get(fr["kind"], 0)
                nav[n] = max(nav[n], clear)
            elif protocol == "maca":
                clear = {"RTS": t + 2, "CTS": t + DATA + 1}.get(fr["kind"], 0)
                nav[n] = max(nav[n], clear)

        for f in range(len(flows)):
            if state[f] == "wait" and expect[f][1] == t:
                state[f], expect[f] = "contend", None
        for n in range(n_nodes):
            frames[n].pop(t, None)
        sensed = energy
    return got


PRESETS = {
    "cells": ([(11, 18), (23, 18), (33, 18), (45, 18)], [(1, 0), (2, 3)]),
    "hidden": ([(14, 20), (28, 16), (42, 20)], [(0, 1), (2, 1)]),
}

out = {"presets": {}, "random": []}
for name, (nodes, flows) in PRESETS.items():
    out["presets"][name] = {proto: sim(nodes, flows, proto, 20000, 461) for proto in ("csma", "maca", "dcf")}

rng = random.Random(826)
for i in range(40):
    n = rng.choice([3, 4, 5, 6])
    nodes = [(round(rng.uniform(1, 59), 2), round(rng.uniform(1, 35), 2)) for _ in range(n)]
    senders = rng.sample(range(n), rng.choice([1, 2]) if n == 3 else rng.choice([2, 3]))
    others = [k for k in range(n) if k not in senders]
    flows = [(s, rng.choice(others)) for s in senders]
    seed = rng.randrange(1, 2**31)
    out["random"].append({
        "nodes": nodes, "flows": flows, "seed": seed,
        "delivered": {proto: sim(nodes, flows, proto, 3000, seed) for proto in ("csma", "maca", "dcf")},
    })
print(json.dumps(out))
