"""Whole messages over a byte stream: four bytes of length, then the body."""
import struct


def send_message(s, body):
    s.sendall(struct.pack("!I", len(body)) + body)


def recv_exactly(s, n):
    data = b""
    while len(data) < n:
        part = s.recv(n - len(data))
        if not part:
            raise EOFError("closed inside a message")
        data += part
    return data


def recv_message(s, limit=1 << 20):
    first = s.recv(1)
    if not first:
        return None  # the sender has finished
    n, = struct.unpack("!I", first + recv_exactly(s, 3))
    if n > limit:
        raise ValueError(f"a message of {n} bytes")
    return recv_exactly(s, n)
