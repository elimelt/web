"""Rows from a file that is read a piece at a time (tested in test_pieces.py)."""


def rows(f, size):
    tail = b""
    while piece := f.read(size):
        *whole, tail = (tail + piece).split(b"\n")
        yield from whole
    if tail:
        yield tail
