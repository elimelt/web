"""Reads page 0 of a small table (what text, n int) straight from its file, without the server.

  python3 -I pages.py show FILE            line pointer, row version, n, and which transactions made and replaced it
  python3 -I pages.py tear FILE NEW.hex    overwrites the first 512 bytes with those of a newer version of the page
"""
import struct
import sys


def show(page):
    lower = struct.unpack_from("<H", page, 12)[0]
    hi, lo = struct.unpack_from("<II", page, 0)
    print(f"page LSN {hi:X}/{lo:X}")
    for i in range((lower - 24) // 4):
        (w,) = struct.unpack_from("<I", page, 24 + 4 * i)
        off = w & 0x7FFF
        xmin, xmax = struct.unpack_from("<II", page, off)
        at = off + page[off + 22]
        if xmin == 0:
            print(f"  {i + 1}: zeros")
            continue
        n = page[at] >> 1  # a short text: one length byte, then the characters
        (value,) = struct.unpack_from("<i", page, (at + n + 3) & ~3)
        print(f"  {i + 1}: {page[at + 1:at + n].decode():5} {value:3}   written by {xmin}" + (f", replaced by {xmax}" if xmax else ""))


def tear(path, newer):
    with open(path, "r+b") as f:
        f.write(newer[:512])


if __name__ == "__main__":
    if sys.argv[1] == "show":
        show(open(sys.argv[2], "rb").read(8192))
    else:
        tear(sys.argv[2], bytes.fromhex(open(sys.argv[3]).read().strip()))
