"""Which socket gets a packet? Asked of a Linux machine with four sockets.

A program called "web" listens on TCP port 443 and holds two connections from
203.0.113.5. A program called "h3" has UDP port 443. The script saves what ss
prints, rearranged and without the states (sockets.txt), then sends one packet
after another from a second network namespace and notes who read it
(answers.json).

Run as root:  python3 record.py
"""

import ctypes
import json
import os
import platform
import socket
import subprocess
import time
from multiprocessing import Pipe, Process
from pathlib import Path

HERE = Path(__file__).parent
HOST, NEAR, FAR = "192.0.2.10", "203.0.113.5", "203.0.113.9"
SERVER, CLIENT = "over-server", "over-client"
libc = ctypes.CDLL(None, use_errno=True)


def sh(cmd):
    return subprocess.run(cmd, shell=True, check=True, capture_output=True, text=True).stdout


def enter(name):
    fd = os.open(f"/run/netns/{name}", os.O_RDONLY)
    if libc.setns(fd, 0x40000000):
        raise OSError(ctypes.get_errno(), "setns")
    os.close(fd)


def program(name, kind, log):
    """Reports every (program, socket, bytes) it reads."""
    libc.prctl(15, name.encode(), 0, 0, 0)
    enter(SERVER)
    s = socket.socket(socket.AF_INET, kind)
    s.bind(("0.0.0.0", 443))
    s.setblocking(False)
    conns = []
    if kind == socket.SOCK_STREAM:
        s.listen()
    log.send("ready")
    while True:
        time.sleep(0.002)
        try:
            if kind == socket.SOCK_STREAM:
                c, peer = s.accept()
                c.setblocking(False)
                conns.append((c, peer))
                log.send([name, "listener", "%s:%d" % peer])
            else:
                data, peer = s.recvfrom(100)
                log.send([name, "its one socket", "%s:%d" % peer])
        except BlockingIOError:
            pass
        for c, peer in conns:
            try:
                if c.recv(100):
                    log.send([name, "connection from %s:%d" % peer, "data"])
            except BlockingIOError:
                pass


def heard(*logs):
    time.sleep(0.1)
    out = []
    for log in logs:
        while log.poll():
            out.append(log.recv())
    return out


def tcp(src, port, to=443):
    s = socket.socket()
    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    s.bind((src, port))
    s.connect((HOST, to))
    return s


def table():
    """What ss prints, a line for each socket, listening ones first."""
    rows = []
    for line in sh(f"ip netns exec {SERVER} ss -Htunap").splitlines():
        proto, state, _, _, here, there, who = line.split()
        rows.append((proto, state, here, there, who.split('"')[1]))
    rows.sort(key=lambda r: (r[0] != "udp", r[1] != "LISTEN", r[3]))
    fmt = "{:<4}{:<6}{:<15}{}"
    lines = [fmt.format("who", "proto", "local", "peer")]
    return lines + [fmt.format(who, proto, here, there) for proto, _, here, there, who in rows]


def main():
    sh(f"ip netns add {SERVER}; ip netns add {CLIENT}")
    sh(f"ip -n {SERVER} link add v0 type veth peer name v1 netns {CLIENT}")
    sh(f"ip -n {SERVER} addr add {HOST}/24 dev v0; ip -n {SERVER} link set v0 up")
    sh(f"ip -n {CLIENT} addr add {NEAR}/24 dev v1; ip -n {CLIENT} addr add {FAR}/24 dev v1; ip -n {CLIENT} link set v1 up")
    sh(f"ip -n {SERVER} route add 203.0.113.0/24 dev v0; ip -n {CLIENT} route add 192.0.2.0/24 dev v1")
    web, web_ = Pipe()
    h3, h3_ = Pipe()
    procs = [Process(target=program, args=("web", socket.SOCK_STREAM, web_), daemon=True),
             Process(target=program, args=("h3", socket.SOCK_DGRAM, h3_), daemon=True)]
    for p in procs:
        p.start()
    assert web.recv() == h3.recv() == "ready"
    enter(CLIENT)
    first, second = tcp(NEAR, 50000), tcp(NEAR, 50001)
    heard(web, h3)

    (HERE / "sockets.txt").write_text("\n".join(table()) + "\n")

    answers = {"kernel": platform.release()}
    second.send(b"x")
    answers[f"tcp {NEAR}:50001 > 443"] = heard(web, h3)
    third = tcp(FAR, 50001)
    answers[f"tcp {FAR}:50001 > 443, first packet"] = heard(web, h3)
    answers["line added"] = [line for line in table() if f"{FAR}:50001" in line]
    u = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    u.bind((NEAR, 50001))
    u.sendto(b"x", (HOST, 443))
    answers[f"udp {NEAR}:50001 > 443"] = heard(web, h3)
    u.connect((HOST, 80))
    u.send(b"x")
    time.sleep(0.05)
    try:
        u.recv(10)
    except OSError as e:
        answers[f"udp {NEAR}:50001 > 80"] = [e.strerror, *heard(web, h3)]
    try:
        tcp(NEAR, 50002, to=80)
    except OSError as e:
        answers[f"tcp {NEAR}:50002 > 80"] = [e.strerror, *heard(web, h3)]
    first.close(), second.close(), third.close()
    (HERE / "answers.json").write_text(json.dumps(answers, indent=1) + "\n")


if __name__ == "__main__":
    try:
        main()
    finally:
        for ns in (SERVER, CLIENT):
            subprocess.run(["ip", "netns", "del", ns], stderr=subprocess.DEVNULL)
