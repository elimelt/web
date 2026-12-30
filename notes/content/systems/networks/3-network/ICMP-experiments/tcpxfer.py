"""A bulk TCP transfer across the path, with progress sampled from TCP_INFO.

    server (in h2):  python3 tcpxfer.py server --port 5001
    client (in h1):  python3 tcpxfer.py client --dst 10.0.3.1 --bytes 4000000 --limit 20

The client samples the sending socket's tcp_info every 0.1 ms: bytes acknowledged,
the current MSS, the path MTU the socket uses and the retransmission count. It
prints one JSON object with the samples and the completion time, or how far it
got when the time limit ran out.
"""

import argparse
import json
import socket
import struct
import threading
import time


def tcp_info(s):
    b = s.getsockopt(socket.IPPROTO_TCP, socket.TCP_INFO, 232)
    snd_mss, = struct.unpack_from("I", b, 16)
    pmtu, = struct.unpack_from("I", b, 60)
    total_retrans, = struct.unpack_from("I", b, 100)
    bytes_acked, = struct.unpack_from("Q", b, 120)
    return snd_mss, pmtu, total_retrans, bytes_acked


def server(port):
    ls = socket.socket()
    ls.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    ls.bind(("0.0.0.0", port))
    ls.listen(1)
    print("ready", flush=True)
    c, _ = ls.accept()
    n = 0
    while True:
        d = c.recv(1 << 16)
        if not d:
            break
        n += len(d)
    c.sendall(struct.pack("!Q", n))
    c.close()


def client(dst, port, nbytes, limit):
    s = socket.socket()
    s.settimeout(limit)
    t0 = time.monotonic()
    s.connect((dst, port))
    samples = []
    stop = threading.Event()

    def sample():
        while not stop.is_set():
            try:
                mss, pmtu, retr, acked = tcp_info(s)
            except OSError:
                break
            samples.append((round(time.monotonic() - t0, 4), acked, mss, pmtu, retr))
            time.sleep(0.0001)

    th = threading.Thread(target=sample, daemon=True)
    th.start()
    done = None
    try:
        s.sendall(b"\xa5" * nbytes)
        s.shutdown(socket.SHUT_WR)
        got = s.recv(8)
        if len(got) == 8 and struct.unpack("!Q", got)[0] == nbytes:
            done = time.monotonic() - t0
    except (socket.timeout, OSError):
        pass
    stop.set()
    th.join()
    try:  # the state at the end, after the last acknowledgement
        mss, pmtu, retr, acked = tcp_info(s)
        samples.append((round(time.monotonic() - t0, 4), acked, mss, pmtu, retr))
    except OSError:
        pass
    s.close()
    return {"bytes": nbytes, "done_s": done, "limit_s": limit, "samples": samples}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("role")
    ap.add_argument("--dst")
    ap.add_argument("--port", type=int, default=5001)
    ap.add_argument("--bytes", type=int, default=4_000_000)
    ap.add_argument("--limit", type=float, default=20)
    a = ap.parse_args()
    if a.role == "server":
        server(a.port)
    else:
        print(json.dumps(client(a.dst, a.port, a.bytes, a.limit)))
