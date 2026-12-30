"""Plays console scripts on real Linux hosts with every ARP setting at its default
and in real time, and writes when each frame was sent and what each host's table
held after each line (raw/clock.json). replay.py covers which frame changes which
table; this covers the timers, the 1 s lock and a host that falls silent. The
figure's model is tested against both. Needs root and Ubuntu's ping (see run.sh)."""
import json
import subprocess
import sys
import threading
import time

from lab import HOSTS, REPLY, Lan
from replay import Wire, run_line

FORGED = "stranger reply 10.0.0.1 is-at stranger to laptop"
# name: (seconds from one line to the next, the lines)
SCRIPTS = {
    "a lie, and how it is undone": (2, ["laptop ping printer", "laptop ping far", FORGED, "laptop ping far", "wait 4"]),
    "a request plants a row": (2, ["stranger ask printer claiming 10.0.0.1", "printer ping far", "wait 10", "printer ping far"]),
    "a neighbor falls silent": (2, ["laptop ping printer", "wait 50", "printer off", "laptop ping printer",
                                    "laptop ping printer", "wait 7", "laptop ping printer"]),
    "nobody has the address": (2, ["laptop ping 10.0.0.77", "wait 4"]),
    "the stranger answers first": (2, [f"laptop ping far & {FORGED}", "laptop ping far"]),
    "locked: a reply": (0.05, ["laptop ping far", FORGED, "wait 1"]),
    "locked: a broadcast reply": (0.05, ["laptop ping far", "stranger reply 10.0.0.1 is-at stranger", "wait 1"]),
    "locked: a request": (0.05, ["laptop ping far", "stranger ask laptop claiming 10.0.0.1", "wait 1"]),
    "locked: an announcement": (0.05, ["laptop ping far", "stranger ask 10.0.0.1 claiming 10.0.0.1", "wait 1"]),
}


def play(n, name, gap, lines, out):
    lan = Lan(n, far=True)
    late = "first" in name
    if late:  # the router's kernel stays silent, and its answer is sent by hand, after the stranger's
        lan.run("router", "sysctl -qw net.ipv4.conf.eth0.arp_ignore=8")
        router = lan.socket(lan.ns("router"), "eth0")
    wire = Wire(lan)
    sock = lan.socket(lan.ns("stranger"), "eth0")
    time.sleep(2)
    start = due = time.monotonic()
    log = []
    for line in lines:
        for part in line.split(" & "):
            w = part.split()
            if w[0] == "wait":
                due += float(w[1]) - gap
            elif w[1] == "off":
                subprocess.run(["ip", "-n", f"arp{n}-sw", "link", "set", f"p{HOSTS[w[0]]}", "down"], check=True)
            elif w[1] == "ping":
                threading.Thread(target=run_line, args=(lan, sock, part)).start()
            else:
                if late:
                    while not any(f[0] == "laptop" and f[2] == "ask" for f in list(wire.frames)):
                        time.sleep(0.001)  # not before the laptop has asked
                run_line(lan, sock, part)
                if late:
                    lan.say(router, REPLY, "router", "laptop", tip="laptop", sha="router")
                    lan.run("router", "ip neigh replace 10.0.0.2 lladdr 02:00:00:00:00:02 dev eth0 nud stale")
                    lan.run("router", "sysctl -qw net.ipv4.conf.eth0.arp_ignore=0")
        due += gap
        time.sleep(max(0, due - time.monotonic()))
        log.append({"do": line, "tables": {h: lan.table(h) for h in HOSTS if h != "stranger"}})
    frames = sorted([round(f[5] - start, 3), *f[:5]] for f in list(wire.frames))
    out.append({"name": name, "gap": gap, "steps": log, "frames": frames})
    time.sleep(2)
    lan.close()


if __name__ == "__main__":
    only = sys.argv[1] if len(sys.argv) > 1 else ""  # part of a name: record that one again
    out = [r for r in json.load(open("raw/clock.json")) if only not in r["name"]] if only else []
    ts = [threading.Thread(target=play, args=(720 + i, name, gap, lines, out)) for i, (name, (gap, lines)) in enumerate(SCRIPTS.items()) if only in name]
    for t in ts:
        t.start()
        time.sleep(0.3)
    for t in ts:
        t.join()
    out.sort(key=lambda r: list(SCRIPTS).index(r["name"]))
    with open("raw/clock.json", "w") as f:
        f.write("[\n" + ",\n".join(json.dumps(r, separators=(",", ":")) for r in out) + "\n]\n")
    for r in out:
        print(r["name"], [s["tables"]["laptop"] for s in r["steps"]])
