"""Checks the three programs the note prints. Counts only, nothing is timed.

    python3 test_pieces.py
"""

import asyncio
import io
import os
import random
import subprocess
import tempfile
import time

import bounded
from rows import rows

HERE = os.path.dirname(os.path.abspath(__file__))


def check_linecount():
    with tempfile.TemporaryDirectory() as d:
        path, exe = os.path.join(d, "f"), os.path.join(d, "linecount")
        rng = random.Random(1)
        with open(path, "wb") as f:
            f.write(bytes(rng.choices(b"ab\n", k=300_000)))
        want = subprocess.run(["wc", "-l", path], capture_output=True, check=True).stdout.split()[0]
        for piece in [1, 7, 4096, 65536, 1 << 20]:
            subprocess.run(["gcc", "-O2", "-Wall", f"-DPIECE={piece}", "-o", exe, os.path.join(HERE, "linecount.c")], check=True)
            got = subprocess.run([exe, path], capture_output=True, check=True).stdout.strip()
            assert got == want, (piece, got, want)
    print("linecount agrees with wc -l")


def check_rows():
    rng = random.Random(2)
    for _ in range(300):
        data = bytes(rng.choices(b"abc\n", k=rng.randrange(60)))
        want = data.split(b"\n")
        if want[-1] == b"":
            want.pop()
        for size in range(1, 70):
            assert list(rows(io.BytesIO(data), size)) == want, (data, size)
    print("rows agrees with split for every piece size")


class Meter:
    """Counts the pieces that have been read and not yet written."""

    def __init__(self, data, write_seconds):
        self.src, self.dst = io.BytesIO(data), io.BytesIO()
        self.write_seconds, self.alive, self.most = write_seconds, 0, 0

    def read(self, n):
        piece = self.src.read(n)
        self.alive += bool(piece)
        self.most = max(self.most, self.alive)
        return piece

    def write(self, piece):
        time.sleep(self.write_seconds)
        self.dst.write(piece)
        self.alive -= 1


async def upper(piece):
    await asyncio.sleep(0)
    return piece.upper()


def most_alive(pieces, waiting):
    data = os.urandom(pieces * bounded.PIECE - 5)
    m = Meter(data, 0.005)
    asyncio.run(bounded.stream(m, m, upper, waiting))
    assert m.dst.getvalue() == data.upper()
    return m.most


def check_failure():
    async def fail(piece):
        raise ValueError("bad piece")

    m = Meter(os.urandom(100 * bounded.PIECE), 0)
    try:
        asyncio.run(asyncio.wait_for(bounded.stream(m, m, fail, 5), 10))
    except* ValueError:
        print("a failing piece stops the stream:", m.most, "of 100 pieces read")
    else:
        raise AssertionError("the failure was lost")


def pipe_capacity():
    r, w = os.pipe()
    os.set_blocking(w, False)
    n = 0
    try:
        while True:
            n += os.write(w, b"x" * 4096)
    except BlockingIOError:
        return n


if __name__ == "__main__":
    check_linecount()
    check_rows()
    check_failure()
    for pieces in (200, 1000):
        for waiting in (1, 20, 0):
            print(f"{pieces} pieces, waiting={waiting}: at most {most_alive(pieces, waiting)} in memory")
    print("bytes a pipe takes before write would block:", pipe_capacity())
