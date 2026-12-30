#!/usr/bin/env python3
"""relay.py LISTEN TARGET BYTES_PER_S: forwards one TCP connection at a fixed rate, as a slow link would."""
import socket, sys, threading, time

listen, target, rate = int(sys.argv[1]), int(sys.argv[2]), float(sys.argv[3])
server = socket.socket()
server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
server.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 65536)
server.bind(("127.0.0.1", listen))
server.listen(1)


def pump(a, b, rate):
    start, sent = time.monotonic(), 0
    try:
        while data := a.recv(32768):
            if rate:
                now, due = time.monotonic(), start + sent / rate
                if due < now - 0.005:
                    start = now - sent / rate
                elif due > now:
                    time.sleep(due - now)
                sent += len(data)
            b.sendall(data)
        b.shutdown(socket.SHUT_WR)
    except OSError:
        pass


while True:
    near, _ = server.accept()
    far = socket.create_connection(("127.0.0.1", target))
    threading.Thread(target=pump, args=(far, near, 0), daemon=True).start()
    threading.Thread(target=pump, args=(near, far, rate), daemon=True).start()
