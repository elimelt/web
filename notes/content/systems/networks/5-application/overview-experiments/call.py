"""One lost audio frame, over TCP and over UDP, on real Linux sockets.

A sender hands one 80-byte frame to its socket every 20 ms, like a voice call.
The emulated path delays every packet by half the round trip and drops the
packet that carries frame LOST. The receiver notes when recv() returns each
frame, and a packet socket beside it notes when the frame reached the machine.
Both ends read the same clock, so the delays are one-way delays.

Needs root, a C compiler and the link emulator of the QUIC note:

    python3 call.py            # writes recorded.json, about four minutes
"""

import json
import os
import platform
import re
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
LINKEM = os.path.join(HERE, "..", "quic-http2-http3-experiments", "linkem.c")
FRAMES, LOST, SIZE, EVERY = 48, 16, 80, 0.020
RTTS, RUNS = [20, 100, 180], 5


def build(where):
    """The emulator counts packets of 1,000 bytes and more; ours are small."""
    source = open(LINKEM).read()
    source, n = re.subn(r"#define DATA_MIN \d+", "#define DATA_MIN 100", source)
    assert n == 1
    out = os.path.join(where, "linkem")
    subprocess.run(["cc", "-O2", "-x", "c", "-", "-o", out],
                   input=source, text=True, check=True)
    return out


def send(sock, to=None):
    start = time.monotonic() + 0.05
    for i in range(FRAMES):
        due = start + i * EVERY
        time.sleep(max(0, due - time.monotonic()))
        frame = struct.pack("!Id", i, time.monotonic()).ljust(SIZE, b"\0")
        sock.sendto(frame, to) if to else sock.sendall(frame)


def receive(read, frames):
    """{frame: one-way delay in ms}, for the frames that come."""
    delay = {}
    while len(delay) < frames:
        frame = read()
        if not frame:
            break
        i, sent = struct.unpack_from("!Id", frame)
        delay[i] = (time.monotonic() - sent) * 1e3
    return delay


def watch(arrived):
    """Fills {frame: one-way delay in ms} as packets reach this machine."""
    s = socket.socket(socket.AF_PACKET, socket.SOCK_DGRAM, socket.htons(0x0800))

    def look():
        while True:
            packet, origin = s.recvfrom(65536)
            now = time.monotonic()
            if origin[2] == socket.PACKET_OUTGOING:
                continue
            head = (packet[0] & 15) * 4
            head += 8 if packet[9] == socket.IPPROTO_UDP else (packet[head + 12] >> 4) * 4
            data = packet[head:struct.unpack_from("!H", packet, 2)[0]]
            for at in range(0, len(data) - SIZE + 1, SIZE):
                i, sent = struct.unpack_from("!Id", data, at)
                arrived.setdefault(i, (now - sent) * 1e3)

    threading.Thread(target=look, daemon=True).start()


def in_ns(pid, code, *args):
    return subprocess.Popen(
        ["nsenter", f"--net=/proc/{pid}/ns/net", sys.executable, "-I",
         os.path.abspath(__file__), code, *args],
        stdout=subprocess.PIPE, stdin=subprocess.PIPE, text=True)


def child(role, proto):
    a, b = "10.30.0.1", "10.30.0.2"  # a receives, b sends
    if role == "recv":
        arrived = {}
        watch(arrived)
        if proto == "udp":
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.bind((a, 5004))
            s.settimeout(1.0)
            print("ready", flush=True)

            def read():
                try:
                    return s.recv(2048)
                except TimeoutError:
                    return b""
        else:
            ls = socket.create_server((a, 5004))
            print("ready", flush=True)
            s, _ = ls.accept()
            f = s.makefile("rb", buffering=0)

            def read():
                got = b""
                while len(got) < SIZE:
                    more = f.read(SIZE - len(got))
                    if not more:
                        break
                    got += more
                return got
        delay = receive(read, FRAMES)
        time.sleep(0.1)  # the watcher may be a moment behind
        print(json.dumps([delay, arrived]), flush=True)
    else:
        if proto == "udp":
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            send(s, (a, 5004))
        else:
            s = socket.create_connection((a, 5004))
            s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            time.sleep(0.3)
            send(s)
            time.sleep(1.5)


def main():
    runs = []
    with tempfile.TemporaryDirectory() as tmp:
        linkem = build(tmp)
        for rtt in RTTS:
            for proto in ("udp", "tcp"):
                for _ in range(RUNS):
                    ends = [subprocess.Popen(["unshare", "--net", "sleep", "60"]) for _ in "ab"]
                    time.sleep(0.2)
                    link = subprocess.Popen(
                        [linkem, "--ns-a", f"/proc/{ends[0].pid}/ns/net", "--ns-b", f"/proc/{ends[1].pid}/ns/net",
                         "--delay-ms", str(rtt / 2), "--rate-mbit", "100", "--queue-kb", "1024"],
                        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
                    assert "ready" in link.stdout.readline()
                    link.stdin.write(f"arm {LOST + 1}\n")
                    link.stdin.flush()
                    assert "armed" in link.stdout.readline()
                    recv = in_ns(ends[0].pid, "recv", proto)
                    assert recv.stdout.readline().strip() == "ready"
                    snd = in_ns(ends[1].pid, "send", proto)
                    delay, arrived = json.loads(recv.stdout.readline())
                    snd.wait()
                    drop = json.loads(link.stdout.readline())
                    assert drop["drop"] == LOST + 1
                    # No other packet was lost, and this one held one frame.
                    assert drop["len"] < 2 * SIZE
                    link.terminate()
                    for e in ends:
                        e.terminate()
                    row, came = ([round(d[str(i)], 1) if str(i) in d else None for i in range(FRAMES)]
                                 for d in (delay, arrived))
                    runs.append({"rtt": rtt, "proto": proto, "delay": row, "arrived": came})
                    print(rtt, proto, row[LOST - 1:LOST + 14], file=sys.stderr, flush=True)
    middle = []
    for rtt in RTTS:
        for proto in ("udp", "tcp"):
            these = [r for r in runs if (r["rtt"], r["proto"]) == (rtt, proto)]
            these.sort(key=lambda r: max(d for d in r["delay"] if d is not None))
            middle.append(these[RUNS // 2])
    json.dump({"kernel": platform.release(), "frames": FRAMES, "lost": LOST, "every_ms": 20, "bytes": SIZE,
               "median": middle, "runs": runs}, open(os.path.join(HERE, "recorded.json"), "w"))


if __name__ == "__main__":
    child(*sys.argv[1:]) if len(sys.argv) > 1 else main()
