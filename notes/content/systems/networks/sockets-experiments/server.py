"""Prints whatever arrives on port 5432, one connection at a time.

Adapted from Computer Networks: A Systems Approach.
    python3 server.py
"""
import socket
import sys

l = socket.socket(socket.AF_INET, socket.SOCK_STREAM)

l.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)

l.bind(("", 5432))

l.listen(5)

while True:
    s, peer = l.accept()
    try:
        while data := s.recv(1024):
            sys.stdout.buffer.write(data)
            sys.stdout.buffer.flush()
    except ConnectionResetError as e:
        print("recv:", e, file=sys.stderr)
    s.close()
