"""One question over UDP, asked until it is answered.

ask() works for any protocol whose replies repeat the first two bytes of
the question, as DNS does. Run it against a name server:

    python3 ask.py 192.0.2.53 example.com
"""

import random
import socket
import struct
import sys
import time


def ask(s, query, wait=1.0, tries=4):
    for _ in range(tries):
        s.send(query)
        end = time.monotonic() + wait
        while (left := end - time.monotonic()) > 0:
            s.settimeout(left)
            try:
                reply = s.recv(65535)
            except TimeoutError:
                break
            if reply[:2] == query[:2]:
                return reply
        wait *= 2
    raise TimeoutError(f"no reply in {tries} tries")


def dns_query(name, number=None):
    """A DNS question for a name's IPv4 address."""
    if number is None:
        number = random.getrandbits(16)
    head = struct.pack("!6H", number, 0x0100, 1, 0, 0, 0)
    labels = [bytes([len(p)]) + p.encode() for p in name.split(".")]
    return head + b"".join(labels) + b"\0" + struct.pack("!2H", 1, 1)


if __name__ == "__main__":
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    s.connect((sys.argv[1], 53))
    print(ask(s, dns_query(sys.argv[2])).hex(" "))
