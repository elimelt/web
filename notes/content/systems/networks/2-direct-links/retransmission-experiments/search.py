"""Plays every game a link can play against window_arq.py, up to a number of
messages in flight, and reports the shortest one that makes it deliver wrong data.

The data of frame i is i itself, so a wrong delivery is easy to see. The link may
deliver or lose the oldest frame or ACK on the wire, and run out the sender's timer
at any moment. With --overtake it may deliver any of them, not just the oldest.
It also wins if a frame can never arrive any more. It loses if no reachable state is either. States are kept relative
to the sender's oldest unacknowledged frame, so the search covers endless messages.

  python3 search.py            writes search.json (about 20 seconds)
"""

import json
import os
import sys
from collections import deque

from window_arq import Receiver, Sender


def step(state, move, cfg):
    """The state after a move, or a string that says how the protocol broke."""
    outstanding, expected, held, frames, acks = state
    numbers, ws, wr, ack_numbers = cfg["numbers"], cfg["send"], cfg["receive"], cfg["ack_numbers"]
    # Shift every place by a multiple of `numbers`, so that places before base stay positive.
    lift = numbers * 100
    s = Sender(numbers, ws, wr == 1)
    s.base, s.next = lift, lift + outstanding
    r = Receiver(numbers, wr)
    r.expected = lift + expected
    r.held = {lift + p: lift + p for p in held}
    frames, acks = [lift + f for f in frames], [lift + a for a in acks]

    kind, i = move
    if kind == "timer":
        frames += s.on_timer()
    elif kind == "resend":  # stricter than any real timer: one frame of the window, any of them
        frames.append(s.base + i)
    elif kind == "lose frame":
        del frames[i]
    elif kind == "lose ack":
        del acks[i]
    elif kind == "frame":
        place = frames.pop(i)
        before = r.expected
        number = r.on_frame(place % numbers, place)
        if r.delivered != list(range(before, r.expected)) or any(p != d for p, d in r.held.items()):
            return "took an old frame for a new one" if place < before + wr else "took a later frame for an earlier one"
        ack = r.expected - 1
        assert ack % numbers == number
        if len(acks) < cfg["flight"]:
            acks.append(ack)
    elif kind == "ack":
        ack = acks.pop(i)
        if ack_numbers:
            s.on_ack(ack % numbers)
        elif s.base < s.next:
            s.base += 1  # an ACK without a number can only mean "the oldest"
    # The sender repeats only from base on. A missing place below that, with no copy on the wire, stays empty.
    if any(p not in r.held and p not in frames for p in range(r.expected, s.base)):
        return "forgot a frame that never arrived"
    if not cfg.get("lazy") or kind == "send":
        frames += s.new_frames()
    b = s.base
    return (s.next - b, r.expected - b, tuple(sorted(p - b for p in r.held)),
            tuple(f - b for f in frames), tuple(a - b for a in acks))


def moves(state, cfg):
    outstanding, _, _, frames, acks = state
    any_order = cfg.get("overtake")
    for i in range(len(frames) if any_order else min(1, len(frames))):
        yield "frame", i
    for i in range(len(acks) if any_order else min(1, len(acks))):
        yield "ack", i
    if frames:
        yield "lose frame", 0
    if acks:
        yield "lose ack", 0
    again = outstanding if cfg["receive"] == 1 else min(1, outstanding)
    if outstanding and len(frames) + again <= cfg["flight"]:
        yield "timer", 0
    if cfg.get("lazy"):
        if outstanding < cfg["send"]:
            yield "send", 0
        if len(frames) < cfg["flight"]:
            for i in range(outstanding):
                yield "resend", i


def search(cfg, limit=3_000_000):
    """Breadth first, so the first break found is a shortest one."""
    start = step((0, 0, (), (), ()), ("start", 0), cfg)
    seen = {start: None}
    queue = deque([start])
    while queue:
        state = queue.popleft()
        for move in moves(state, cfg):
            after = step(state, move, cfg)
            if isinstance(after, str):
                path = [move]
                while seen[state]:
                    state, m = seen[state]
                    path.append(m)
                return {"broken": after, "moves": len(path), "path": [f"{k} {i}" if i else k for k, i in path[::-1]], "states": len(seen)}
            if after not in seen:
                seen[after] = (state, move)
                queue.append(after)
        if len(seen) > limit:
            return {"broken": "?", "moves": None, "states": len(seen)}
    return {"broken": None, "moves": None, "states": len(seen)}


def config(numbers, send, receive, flight, ack_numbers=True, **more):
    return {"numbers": numbers, "send": send, "receive": receive, "flight": flight, "ack_numbers": ack_numbers, **more}


def sweep():
    """Every pair of windows with 1 to 8 numbers, the link that overtakes, and ACKs without numbers."""
    rows = []
    for numbers in range(1, 9):
        for send in range(1, numbers + 1):
            for receive in range(1, numbers + 1):
                r = search(config(numbers, send, receive, max(send, 4) + 1))
                rows.append({"numbers": numbers, "send": send, "receive": receive, "flight": max(send, 4) + 1, **r})
                if numbers <= 4:  # a sender that waits before it sends, and resends any frame it likes
                    lazy = search(config(numbers, send, receive, 4, lazy=True))
                    rows[-1]["lazy_broken"] = lazy["broken"]
                    rows[-1]["lazy_states"] = lazy["states"]
    special = {
        "one bit, ACKs without numbers": search(config(2, 1, 1, 4, ack_numbers=False)),
        "one bit, 12 in flight": search(config(2, 1, 1, 12)),
        **{f"{n} numbers, one frame at a time, overtaking": search(config(n, 1, 1, 6, overtake=True)) for n in (2, 3, 4)},
    }
    return {"rows": rows, "special": special}


if __name__ == "__main__":
    if len(sys.argv) > 1:
        numbers, send, receive, flight = map(int, sys.argv[1:5])
        flags = {k: f"--{k}" in sys.argv for k in ("lazy", "overtake")}
        print(json.dumps(search(config(numbers, send, receive, flight, ack_numbers="--plain-acks" not in sys.argv, **flags)), indent=1))
    else:
        out = sweep()
        for r in out["rows"]:
            assert r["broken"] != "?", r
            assert (r["broken"] is None) == (r["send"] + r["receive"] <= r["numbers"]), r
            assert (r.get("lazy_broken", r["broken"]) is None) == (r["broken"] is None), r
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "search.json"), "w") as f:
            f.write('{"special": ' + json.dumps(out["special"], indent=1) + ',\n"rows": [\n' + ",\n".join(json.dumps(r) for r in out["rows"]) + "\n]}\n")
        safe = [r for r in out["rows"] if not r["broken"]]
        print(f"{len(out['rows'])} pairs of windows, {len(safe)} safe, all with send + receive <= numbers; "
              f"{sum(r['states'] for r in safe):,} states searched for those")
        print(json.dumps(out["special"], indent=1))
