"""Spanning tree on the note's LAN: what each change does, and how long it cuts hosts off.

The bridges run the kernel's own 802.1D protocol with its default timers. After 37 s
(the tree has formed) one thing changes, at a random moment between two hellos: the
spare cable goes in, or one cable comes out. Every host sends a frame to every other
host each 100 ms and a broadcast each second. Every 20 ms the script reads each
cable port's state, each bridge's idea of the root, and the best message each
port holds. An outage is the longest gap in what one host hears from another, so
it is known to about 0.1 s.

With "quiet", nobody broadcasts, and the run goes on for 7 minutes, so that the bridges' stale
tables show. That run is about minutes and may share the machine.

    python3 stp_runs.py <"plug s1-s3" | "cut s1-s2" | "power on"> <seed> [quiet]
"""

import json
import random
import sys
import time

from lan import SWITCHES, SYS, Lan, port, read

SETTLE = 37.0


def run(what, seed, quiet):
    verb, name = what.split()
    lan = Lan(stp=True, spare=verb != "plug")
    t0 = lan.t0
    t_event = 0.0 if verb == "power" else SETTLE + random.Random(f"{what}{seed}").uniform(0, 2)
    end = 33.0 if verb == "power" else t_event + (420 if quiet else 57)
    pairs = [a + b for a in "ABC" for b in "ABC" if a != b]
    heard = {p: [] for p in pairs}
    ids = {read(f"{SYS}/{s}/bridge/bridge_id"): s for s in SWITCHES}
    log, last = [], {}

    def note(now, key, value):
        if last.get(key) != value:
            last[key] = value
            log.append([now, *key, value])

    done, probe, seq = verb == "power", 0.0, 0
    while (now := time.monotonic() - t0) < end:
        if not done and now >= t_event:
            lan.cable(name, verb == "plug")
            t_event, done = time.monotonic() - t0, True
        for p, s in lan.states().items():
            note(now, ("port", p), s)
        for s in SWITCHES:
            note(now, ("root", s), ids[read(f"{SYS}/{s}/bridge/root_id")])
            for n in (3, 4):
                b = f"{SYS}/{port(s, n)}/brport"
                note(now, ("holds", port(s, n)), f"{ids[read(b + '/designated_root')]} {read(b + '/designated_cost')} {ids[read(b + '/designated_bridge')]}")
        for h in "ABC":
            for src, _ in lan.received(h):
                heard[src + h].append(now)
        if now >= probe:
            for a, b in pairs:
                lan.send(a, b, seq=seq)
            if seq % 10 == 0 and not quiet:
                for h in "ABC":
                    lan.send(h, "*", seq=seq)
            seq, probe = seq + 1, probe + 0.1
        time.sleep(0.02)
    lan.close()
    outage = {}
    for pair, ts in heard.items():
        marks = [0.0] if verb == "power" else [t for t in ts if t < t_event][-1:]
        marks += [t for t in ts if t >= t_event]
        if end - marks[-1] > 1:
            marks.append(end)
        gap, start = max((b - a, a) for a, b in zip(marks, marks[1:]))
        outage[pair] = [round(start - t_event, 1), round(start + gap - t_event, 1)] if gap > 0.5 else None
    before = {f"{k} {p}": v for t, k, p, v in log if t < t_event - 0.1}
    log = [[round(t - t_event, 2), *x] for t, *x in log if t >= t_event - 0.1]
    return {"what": what, "seed": seed, "quiet": quiet, "watched_s": round(end - t_event), "outage": outage, "before": before, "log": log}


if __name__ == "__main__":
    print(json.dumps(run(sys.argv[1], int(sys.argv[2]), sys.argv[3:] == ["quiet"])))
