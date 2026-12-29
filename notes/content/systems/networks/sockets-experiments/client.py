"""Sends each line of standard input to port 5432 on a host, then prints
the answer.

Adapted from Computer Networks: A Systems Approach.
    python3 client.py localhost
"""
import socket
import sys

s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
s.connect((sys.argv[1], 5432))

for line in sys.stdin.buffer:
    s.sendall(line)

# that was all: read the answer until its end
s.shutdown(socket.SHUT_WR)
while data := s.recv(1024):
    sys.stdout.buffer.write(data)

s.close()
