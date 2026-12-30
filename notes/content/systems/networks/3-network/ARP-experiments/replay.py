"""Replays console scripts on real Linux hosts in network namespaces and writes,
for each step, the line run, the frames seen on the segment, and every host's
table afterwards (raw/replay.json). The figure's model is tested against it.

Entries don't age here: base_reachable_time, the delay before probing and the
stale time are all set far out (see Lan(ages=False)), so only frames change a
table. Steps are more than a second apart, past Linux's 1 s lock time; clock.py
records the timers and the lock. Needs root; run with Ubuntu's ping on PATH (see run.sh)."""
import json
import random
import socket as S
import sys
import threading
import time

from lab import FAR, HOSTS, REPLY, REQUEST, Lan, ip_of

NAME = {f"02:00:00:00:00:{k:02d}": h for h, k in HOSTS.items()} | {"ff:ff:ff:ff:ff:ff": "all"}
PINGS = [("laptop", "printer"), ("laptop", "far"), ("printer", "far"), ("printer", "laptop"), ("router", "laptop")]
CLAIMS = ["router", "laptop", "printer"]
WHO = ["laptop", "printer", "router"]


def a_line(rng):
    """One console line: a ping, a forged reply (unicast or broadcast), or a forged request."""
    r = rng.random()
    if r < 0.3:
        a, b = rng.choice(PINGS)
        return f"{a} ping {b}"
    if r < 0.65:
        claim = rng.choice(CLAIMS)
        to = rng.choice(WHO + ["all"])
        return f"stranger reply {ip_of(claim)} is-at stranger" + ("" if to == "all" else f" to {to}")
    return f"stranger ask {ip_of(rng.choice(WHO))} claiming {ip_of(rng.choice(CLAIMS))}"


def run_line(lan, sock, line):
    """Carries out one console line on the real hosts."""
    w = line.split()
    if w[1] == "ping":
        dst = FAR if w[2] == "far" else ip_of(w[2]) if w[2] in HOSTS else w[2]
        lan.run(w[0], f"ping -c 1 -W 1 {dst}", check=False)
    elif w[1] == "reply":
        claim, owner = w[2], w[4]
        to = w[6] if len(w) > 6 else None
        lan.say(sock, REPLY, claim, to, tip=(ip_of(to) if to else claim))
    else:  # ask <target> claiming <claim>: broadcast who-has target tell claim
        target, claim = w[2], w[4]
        lan.say(sock, REQUEST, claim, None, tip=target)


class Wire:
    """Every frame each host sends, seen once as it enters the switch."""

    def __init__(self, lan):
        self.frames = []
        self.socks = [lan.socket(f"arp{lan.n}-sw", f"p{k}", 0x0003) for k in HOSTS.values()]
        for s in self.socks:
            threading.Thread(target=self.read, args=(s,), daemon=True).start()

    def read(self, s):
        while True:
            try:
                b, addr = s.recvfrom(200)
            except OSError:
                return
            if addr[2] == S.PACKET_OUTGOING:
                continue
            to, frm, kind = NAME.get(b[:6].hex(":")), NAME.get(b[6:12].hex(":")), b[12:14]
            ip = lambda i: S.inet_ntoa(b[i:i + 4])
            if kind == b"\x08\x06":
                self.frames.append([frm, to, "ask" if b[21] == 1 else "tell", ip(28), ip(38), time.monotonic()])
            elif kind == b"\x08\x00" and b[23] == 1:
                self.frames.append([frm, to, "ping" if b[34] == 8 else "pong", ip(26), ip(30), time.monotonic()])


def play(n, lines, out):
    lan = Lan(n, ages=False, far=True)
    wire = Wire(lan)
    sock = lan.socket(lan.ns("stranger"), "eth0")
    time.sleep(1)
    log = []
    for line in lines:
        wire.frames.clear()
        run_line(lan, sock, line)
        time.sleep(0.2)
        frames = [f[:5] for f in wire.frames]
        log.append({"do": line, "frames": frames, "tables": {h: lan.table(h) for h in HOSTS if h != "stranger"}})
        time.sleep(1.1)
    out.append(log)
    lan.close()


def every_line():
    out = ["laptop ping printer", "laptop ping far", "printer ping far"]
    for claim in CLAIMS:
        for to in WHO:
            out.append(f"stranger reply {ip_of(claim)} is-at stranger to {to}")
        out.append(f"stranger reply {ip_of(claim)} is-at stranger")
    for target in WHO:
        for claim in CLAIMS:
            out.append(f"stranger ask {ip_of(target)} claiming {ip_of(claim)}")
    return out


if __name__ == "__main__":
    lans, length, seed = (int(x) for x in (sys.argv[1:] + ["10", "18", "826"][len(sys.argv) - 1:]))
    rng = random.Random(seed)
    runs = [[a_line(rng) for _ in range(length)] for _ in range(lans - 1)]
    runs.append(every_line())  # every forged frame once, on warmed tables
    out = []
    ts = [threading.Thread(target=play, args=(100 + i, r, out)) for i, r in enumerate(runs)]
    for t in ts:
        t.start()
        time.sleep(0.2)
    for t in ts:
        t.join()
    with open("raw/replay.json", "w") as f:
        f.write("[\n" + ",\n".join(json.dumps(r, separators=(",", ":")) for r in out) + "\n]\n")
    print(len(out), "runs", sum(map(len, out)), "steps")
