"""python3 -m unittest test_ask: ask() against servers that misbehave."""

import socket
import threading
import time
import unittest

from ask import ask, dns_query


def pair(answer):
    """A connected client socket, and a server that runs answer(sock, data, peer, n)."""
    srv = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    srv.bind(("127.0.0.1", 0))
    seen = []

    def run():
        while True:
            data, peer = srv.recvfrom(2048)
            seen.append(time.monotonic())
            answer(srv, data, peer, len(seen))

    threading.Thread(target=run, daemon=True).start()
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    s.connect(srv.getsockname())
    return s, seen


class Ask(unittest.TestCase):
    def test_answer(self):
        s, _ = pair(lambda srv, d, p, n: srv.sendto(d + b"!", p))
        self.assertEqual(ask(s, b"\x01\x02x"), b"\x01\x02x!")

    def test_first_two_lost(self):
        s, seen = pair(lambda srv, d, p, n: n == 3 and srv.sendto(d, p))
        self.assertEqual(ask(s, b"\x01\x02x", wait=0.05), b"\x01\x02x")
        self.assertEqual(len(seen), 3)

    def test_other_answers_are_skipped(self):
        def answer(srv, d, p, n):
            for x in b"\x09\x09old", b"", b"\x01", d + b"new":
                srv.sendto(x, p)

        s, seen = pair(answer)
        self.assertEqual(ask(s, b"\x01\x02x"), b"\x01\x02xnew")
        self.assertEqual(len(seen), 1)

    def test_silence(self):
        s, seen = pair(lambda *a: None)
        start = time.monotonic()
        with self.assertRaises(TimeoutError):
            ask(s, b"\x01\x02x", wait=0.04)
        self.assertGreaterEqual(time.monotonic() - start, 0.04 * 15)
        self.assertEqual(len(seen), 4)

    def test_nobody_there(self):
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        free = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        free.bind(("127.0.0.1", 0))
        s.connect(free.getsockname())
        free.close()
        start = time.monotonic()
        with self.assertRaises(ConnectionRefusedError):
            ask(s, b"\x01\x02x")
        self.assertLess(time.monotonic() - start, 0.5)

    def test_question(self):
        self.assertEqual(
            dns_query("example.com", 0x1A2B).hex(),
            "1a2b01000001000000000000076578616d706c6503636f6d0000010001",
        )


if __name__ == "__main__":
    unittest.main()
