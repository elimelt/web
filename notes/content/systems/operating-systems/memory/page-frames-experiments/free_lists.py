"""Rebuilds the kernel's free lists from nothing but which frames are free.

python3 free_lists.py MAP.gz    a recorded map, with the kernel's own counts to compare
sudo python3 free_lists.py      the running machine, which may change between the two reads
"""
import gzip
import os
import struct
import sys


def free_lists(free):
    """Count free blocks of 1, 2, 4 ... 1024 pages."""
    counts = []
    for order in range(10):
        bit = 1 << order
        pairs = {f for f in free if f ^ bit in free}
        counts.append(len(free) - len(pairs))
        free = {f & ~bit for f in pairs}
    return counts + [len(free)]


def recorded(path):
    kernel, frames = gzip.open(path, "rt").read().split("\n")[:2]
    bits = bin(int("1" + frames, 16))[3:]
    return [int(n) for n in kernel.split()[4:]], {f for f, b in enumerate(bits) if b == "1"}


def running():
    file, flags = os.open("/proc/kpageflags", os.O_RDONLY), b""
    while part := os.read(file, 1 << 20):
        flags += part
    lines = [line.split()[4:] for line in open("/proc/buddyinfo")]
    kernel = [sum(int(n) for n in column) for column in zip(*lines)]
    return kernel, {f for f, (v,) in enumerate(struct.iter_unpack("Q", flags)) if v >> 10 & 1}


if __name__ == "__main__":
    kernel, free = recorded(sys.argv[1]) if sys.argv[1:] else running()
    print("from the frames", *free_lists(free))
    print("from the kernel", *kernel)
