"""One prompt, two processes and a paced wire between them, on one CPU.

The parent runs a real Llama-shaped forward pass (random weights, one thread)
and sends every layer's keys and values over loopback TCP to a child process.
A sender thread releases 64 KiB slices no faster than the wire's rate, as in
the GPU interconnects note. The K,V go out either after the last layer or
layer by layer. The child notes when the last byte arrived and returns a
checksum of all it received.

    python paced_transfer.py OUT.json [--runs 15] [--quick]

The machine must be otherwise idle. Needs torch and numpy.
"""

import argparse
import ctypes
import json
import os
import platform
import queue
import random
import socket
import struct
import threading
import time
import zlib

import numpy as np
import torch
import torch.nn.functional as F

SLICE = 64 * 1024
TOKENS, DIM, LAYERS, HEADS, FF = 512, 512, 16, 8, 1408
BYTES = TOKENS * LAYERS * 2 * DIM * 4  # keys and values, float32
SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2, 4]  # wire over the rate K,V is made


def setup_thread(core):
    os.sched_setaffinity(0, {core})  # 0 is the calling thread
    ctypes.CDLL(None).prctl(29, 1, 0, 0, 0)  # PR_SET_TIMERSLACK, 1 ns


class Model:
    def __init__(self):
        torch.manual_seed(0)
        w = lambda a, b: torch.randn(a, b) * 0.02
        d = DIM
        self.w = [{"q": w(d, d), "k": w(d, d), "v": w(d, d), "o": w(d, d),
                   "a": w(FF, d), "b": w(FF, d), "c": w(d, FF)} for _ in range(LAYERS)]

    def layer(self, i, x):
        w, n = self.w[i], len(x)
        norm = lambda y: y / (y.pow(2).mean(-1, keepdim=True).sqrt() + 1e-6)
        heads = lambda y: y.view(n, HEADS, DIM // HEADS).transpose(0, 1)
        y = norm(x)
        q, k, v = (heads(F.linear(y, w[c])) for c in "qkv")
        a = F.scaled_dot_product_attention(q[None], k[None], v[None], is_causal=True)[0]
        x = x + F.linear(a.transpose(0, 1).reshape(n, DIM), w["o"])
        y = norm(x)
        x = x + F.linear(F.silu(F.linear(y, w["a"])) * F.linear(y, w["b"]), w["c"])
        return x, torch.stack((k, v)).contiguous().numpy()


def receiver(port):
    setup_thread(3)
    buf = bytearray(BYTES)
    view = memoryview(buf)
    s = socket.create_connection(("127.0.0.1", port))
    while True:
        got = 0
        while got < BYTES:
            n = s.recv_into(view[got:], min(BYTES - got, 1 << 20))
            if n == 0:
                os._exit(0)
            got += n
        end = time.perf_counter()  # CLOCK_MONOTONIC, shared by processes
        s.sendall(struct.pack("dI", end, zlib.crc32(buf)))


class Wire:
    def __init__(self):
        srv = socket.socket()
        srv.bind(("127.0.0.1", 0))
        srv.listen(1)
        if os.fork() == 0:
            receiver(srv.getsockname()[1])
        self.sock, _ = srv.accept()
        self.sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        self.jobs = queue.Queue()
        self.rate = None
        threading.Thread(target=self.run, daemon=True).start()

    def run(self):
        setup_thread(1)
        free = 0.0
        while True:
            view = memoryview(self.jobs.get()).cast("B")
            for o in range(0, len(view), SLICE):
                piece = view[o : o + SLICE]
                free = max(free, time.perf_counter()) + len(piece) / self.rate
                wait = free - time.perf_counter()
                if wait > 0:
                    time.sleep(wait)
                self.sock.sendall(piece)


def once(model, wire, x, rate, by_layer):
    wire.rate = rate
    kept, ready = [], []
    t0 = time.perf_counter()
    h = x
    for i in range(LAYERS):
        h, kv = model.layer(i, h)
        kept.append(kv)
        ready.append(time.perf_counter() - t0)
        if by_layer:
            wire.jobs.put(kv)
    if not by_layer:
        for kv in kept:
            wire.jobs.put(kv)
    end, crc = struct.unpack("dI", wire.sock.recv(12, socket.MSG_WAITALL))
    want = 0
    for kv in kept:
        want = zlib.crc32(kv.tobytes(), want)
    assert crc == want, "the bytes that arrived are not the bytes that were made"
    return ready, end - t0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--runs", type=int, default=15)
    ap.add_argument("--quick", action="store_true")
    a = ap.parse_args()
    if a.quick:
        a.runs = 2
    torch.set_num_threads(1)
    torch.set_grad_enabled(False)
    model, wire = Model(), Wire()
    setup_thread(2)
    x = torch.randn(TOKENS, DIM)
    for _ in range(5):
        once(model, wire, x, 1e12, True)
    plan = [(s, b, r) for s in SPEEDS for b in (False, True) for r in range(a.runs)]
    random.Random(0).shuffle(plan)
    calibrate = lambda: float(np.median([once(model, wire, x, 1e12, False)[0][-1] for _ in range(5)]))
    prefill = calibrate()
    runs = []
    for i, (speed, by_layer, _) in enumerate(plan):
        if i % 20 == 0:
            prefill = calibrate()
        ready, end = once(model, wire, x, speed * BYTES / prefill, by_layer)
        runs.append({"speed": speed, "by_layer": by_layer, "prefill": round(prefill, 5),
                     "ready": [round(r, 5) for r in ready], "end": round(end, 5)})
    cpu = next(l.split(":")[1].strip() for l in open("/proc/cpuinfo") if l.startswith("model name"))
    json.dump({"bytes": BYTES, "tokens": TOKENS, "layers": LAYERS,
               "machine": f"{os.cpu_count()} vCPU {cpu}, Linux {platform.release()}",
               "software": f"Python {platform.python_version()}, torch {torch.__version__}, numpy {np.__version__}",
               "date": time.strftime("%Y-%m-%d"), "runs": runs}, open(a.out, "w"))


if __name__ == "__main__":
    main()
