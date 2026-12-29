"""Random event logs, replayed on Linux bridges, to check the switch in switch.py.

Each log starts from freshly made bridges and has 14 events: a frame from one host to
another or to everyone, sometimes signed with another host's address; C moving to
a free socket; the spare cable going in or out; or every table being emptied (in
place of 300 quiet seconds). switch.py runs beside the kernel. After each event
every table and every host's frames must agree. A frame that switch.py says would
circle forever is not sent. The figure's model is tested on the logs in events.json.
"""

import json
import random
import sys
import time

from lan import CABLES, HOMES, Lan
from switch import Switch

FAR = {a: b for a, b in CABLES.values()} | {b: a for a, b in CABLES.values()}


class Model:
    def __init__(self):
        self.sw = {s: Switch({1, 2, 3, 4}) for s in ("s1", "s2", "s3")}
        self.at = dict(HOMES)
        self.spare = False

    def live(self, end):
        return self.spare or end not in CABLES["s1-s3"]

    def send(self, src, dst, signed):
        """Hosts' copies, or None if the frame never stops circling."""
        host = {end: h for h, end in self.at.items()}
        got = {h: 0 for h in "ABC"}
        flying = [self.at[src]]
        for _ in range(12):
            nxt = []
            for s, n in flying:
                for out in sorted(self.sw[s].frame(signed or src, dst, n, 0)):
                    if (s, out) in host:
                        got[host[s, out]] += 1
                    elif (s, out) in FAR and self.live((s, out)):
                        nxt.append(FAR[s, out])
            flying = nxt
            if not flying:
                return got
        return None

    def dead(self, s, n):
        """A port without a cable forgets what it heard there."""
        t = self.sw[s].table
        for h in [h for h, (p, _) in t.items() if p == n]:
            del t[h]

    def tables(self):
        return {s: {h: p for h, (p, _) in sorted(w.table.items())} for s, w in self.sw.items()}

    def copy(self):
        m = Model()
        m.at, m.spare = dict(self.at), self.spare
        for s in self.sw:
            m.sw[s].table = dict(self.sw[s].table)
        return m


def one_log(rng):
    lan, m, log = Lan(stp=False, spare=False), Model(), []
    time.sleep(0.15)
    for h in "ABC":
        lan.received(h)
    skipped = 0
    while len(log) < 14:
        kind = rng.choices(["send", "move", "spare", "forget"], [10, 2, 2, 0.7])[0]
        got = {h: 0 for h in "ABC"}
        if kind == "send":
            src = rng.choice("ABC")
            dst = rng.choice([h for h in "ABC*" if h != src])
            signed = rng.choice([h for h in "ABC" if h not in (src, dst)] or [None]) if rng.random() < 0.12 else None
            trial = m.copy()
            if trial.send(src, dst, signed) is None:
                skipped += 1
                continue
            got = m.send(src, dst, signed)
            lan.send(src, dst, signed)
            event = ["send", src, dst, signed]
        elif kind == "move":
            taken = set(m.at.values())
            to = rng.choice([(s, n) for s in m.sw for n in (1, 2) if (s, n) not in taken])
            m.dead(*m.at["C"])
            m.at["C"] = to
            lan.move("C", to)
            event = ["move", *to]
        elif kind == "spare":
            m.spare = not m.spare
            lan.cable("s1-s3", m.spare)
            if not m.spare:
                for end in CABLES["s1-s3"]:
                    m.dead(*end)
            event = ["spare", m.spare]
        else:
            for w in m.sw.values():
                w.table.clear()
            lan.forget()
            event = ["forget"]
        time.sleep(0.03 if kind == "send" else 0.12)
        real = {h: len(lan.received(h)) for h in "ABC"}
        tables = {s: dict(sorted(t.items())) for s, t in lan.tables().items()}
        log.append({"event": event, "got": real, "tables": tables})
        assert real == got, (log, got)
        assert tables == m.tables(), (log, m.tables())
    lan.close()
    return log, skipped


def main():
    rng = random.Random(7)
    n = int(sys.argv[1])
    logs, skipped = [], 0
    for _ in range(n):
        log, s = one_log(rng)
        logs.append(log)
        skipped += s
    with open("events.json", "w") as f:
        json.dump({"logs": logs, "endless_frames_not_sent": skipped}, f, separators=(",", ":"))
    count = sum(len(x) for x in logs)
    print(f"{n} logs, {count} events agree with the kernel; {skipped} endless frames were not sent")


if __name__ == "__main__":
    main()
