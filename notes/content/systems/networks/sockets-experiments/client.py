"""Sends each line of standard input to port 5432 on a host.

Adapted from Computer Networks: A Systems Approach.
    python3 client.py localhost
"""
import socket
import sys

s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
s.connect((sys.argv[1], 5432))

for line in sys.stdin.buffer:
    s.sendall(line)

s.close()
