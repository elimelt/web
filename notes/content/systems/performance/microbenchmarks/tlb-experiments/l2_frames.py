"""Where do the chase's lines land in an L2 of 2,048 sets and 16 ways?

An L2 is looked up by physical address, bits 6 to 16. Bits 12 to 16 are the
kernel's choice with 4 KiB pages (drawn at random here) and the program's with
2 MiB pages. A cyclic chase misses on every line of a set that holds more than 16
(least recently used is evicted). A model, not a measurement.
"""
import numpy as np

rng = np.random.default_rng(1)


def share_missing(frame, page):
    line = (page.astype(np.uint64) * np.uint64(0x9E3779B97F4A7C15)) >> np.uint64(58)
    sets = ((frame & 31) << 6) | line.astype(np.int64)
    held = np.bincount(sets, minlength=2048)
    return held[held > 16].sum() / len(page)


print("region   4 KiB pages   2 MiB pages")
for mib in (32, 64, 90, 128, 181, 256):
    page = np.arange(mib * 256)
    small = np.mean([share_missing(rng.integers(0, 1 << 21, len(page)), page) for _ in range(20)])
    print(f"{mib:4} MiB   {small:11.0%}   {share_missing(page, page):11.0%}")
