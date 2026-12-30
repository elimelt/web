"""Asks 2,000 numbered questions through a relay that loses, repeats and
delays datagrams, with ask() as printed and with parts of it taken out.

Usage: python3 trial.py > trial.json      (about a minute, loopback only)

The relay drops each datagram with probability 0.2 in each direction, sends
1 in 20 twice, and holds 1 in 10 replies back for 60 to 400 ms. The others
take 5 to 15 ms each way. A question is "number, n" and the right answer is
"number, 3n". The first wait is 50 ms instead of one second, so that the
whole run fits in a minute: only its ratio to the delays matters. Eight
clients with a socket each ask 250 questions, one after another.
"""

import heapq
import json
import platform
import random
import socket
import struct
import threading
import time

from ask import ask

LOSS, TWICE, LATE = 0.2, 0.05, 0.1
CLIENTS, EACH, WAIT, TRIES = 8, 250, 0.05, 4


def server(sock, served):
    while True:
        try:
            data, peer = sock.recvfrom(2048)
        except OSError:
            return
        number, n = struct.unpack("!HI", data)
        served.append((number, n))
        sock.sendto(struct.pack("!HI", number, 3 * n), peer)


def relay(client, target, rng, stop):
    """One client's path: datagrams wait in a heap until they are due."""
    front = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    front.bind(("127.0.0.1", 0))
    back = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    back.connect(target)
    client.connect(front.getsockname())
    front.connect(client.getsockname())
    front.setblocking(False)
    back.setblocking(False)
    due, k = [], 0

    def run():
        nonlocal k
        while not stop.is_set():
            now = time.monotonic()
            for src, dst, reply in (front, back, False), (back, front, True):
                while True:
                    try:
                        data = src.recv(2048)
                    except (BlockingIOError, ConnectionRefusedError):
                        break
                    if rng.random() < LOSS:
                        continue
                    for _ in range(2 if rng.random() < TWICE else 1):
                        d = rng.uniform(0.005, 0.015)
                        if reply and rng.random() < LATE:
                            d = rng.uniform(0.06, 0.4)
                        k += 1
                        heapq.heappush(due, (now + d, k, dst, data))
            while due and due[0][0] <= now:
                _, _, dst, data = heapq.heappop(due)
                try:
                    dst.send(data)
                except ConnectionRefusedError:
                    pass
            time.sleep(0.0005)

    threading.Thread(target=run, daemon=True).start()


def no_number(s, query, wait, tries):
    """ask() without the comparison of the first two bytes."""
    for _ in range(tries):
        s.send(query)
        s.settimeout(wait)
        try:
            return s.recv(65535)
        except TimeoutError:
            wait *= 2
    raise TimeoutError


VARIANTS = {
    "as printed": lambda s, q: ask(s, q, WAIT, TRIES),
    "one try": lambda s, q: ask(s, q, WAIT, 1),
    "no number check": lambda s, q: no_number(s, q, WAIT, TRIES),
}


def trial(fn, seed):
    served, stop = [], threading.Event()
    srv = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    srv.bind(("127.0.0.1", 0))
    threading.Thread(target=server, args=(srv, served), daemon=True).start()
    out = {"right": 0, "wrong": 0, "none": 0}
    lock = threading.Lock()

    def client(c):
        rng = random.Random(f"{seed}/{c}")
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.bind(("127.0.0.1", 0))
        relay(s, srv.getsockname(), rng, stop)
        for i in range(EACH):
            n = c * EACH + i + 1
            try:
                reply = fn(s, struct.pack("!HI", n, n))
                kind = "right" if struct.unpack("!HI", reply)[1] == 3 * n else "wrong"
            except TimeoutError:
                kind = "none"
            with lock:
                out[kind] += 1

    threads = [threading.Thread(target=client, args=(c,)) for c in range(CLIENTS)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    stop.set()
    counts = {}
    for x in served:
        counts[x] = counts.get(x, 0) + 1
    out["served more than once"] = sum(1 for v in counts.values() if v > 1)
    srv.close()
    return out


if __name__ == "__main__":
    runs = {name: [trial(fn, seed) for seed in range(3)] for name, fn in VARIANTS.items()}
    print(json.dumps({"kernel": platform.release(), "python": platform.python_version(),
                      "questions": CLIENTS * EACH, "loss": LOSS, "twice": TWICE, "late": LATE,
                      "wait": WAIT, "tries": TRIES, "runs": runs}, indent=1))
