"""How few flips can fool each CRC? Run: python3 distance.py

An error passes a CRC exactly when it is a multiple of the generator G, so the
code's distance at a given length is the fewest terms any multiple of G has at
that length. Here x**i mod G is tabulated and multiples with 2, 3, 4 and 5
terms are searched for exhaustively. (Multiplying by x changes nothing, so one
term can be fixed at x**0.) The answers are lengths of the whole codeword in
bits, check bits included: the shortest one in which such a multiple fits.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np

CRC16 = 0x11021
CRC32 = 0x104C11DB7


def powers(gen: int, n: int) -> np.ndarray:
    """x**i mod gen for i < n."""
    top = 1 << (gen.bit_length() - 1)
    out, r = np.empty(n, dtype=np.int64), 1
    for i in range(n):
        out[i] = r
        r <<= 1
        if r & top:
            r ^= gen
    return out


def shortest(gen: int, terms: int, limit: int) -> int | None:
    """Bits in the shortest multiple of gen with this many terms, or None if
    there is none of up to `limit` bits."""
    p = powers(gen, limit)
    if terms == 2:
        hits = np.flatnonzero(p[1:] == 1)
        return int(hits[0]) + 2 if len(hits) else None
    # 1 + x**i + (terms - 2 more) = 0. Take the largest exponent as `last` and
    # ask whether the terms before it can add up to it.
    order = np.argsort(p[1:], kind="stable") + 1
    keys = p[order]
    best = None

    def look(values, floor):
        """Smallest exponent above `floor` whose power is in `values`."""
        nonlocal best
        at = np.searchsorted(keys, values)
        at[at == len(keys)] = 0
        ok = (keys[at] == values) & (order[at] > floor)
        if ok.any():
            e = int(order[at][ok].min())
            best = e if best is None else min(best, e)

    if terms == 3:
        idx = np.arange(1, limit)
        look(1 ^ p[1:], idx)
    elif terms == 4:
        for i in range(1, limit):
            if best is not None and i >= best:
                break
            j = np.arange(i + 1, limit)
            look(1 ^ p[i] ^ p[j], j)
    elif terms == 5:
        for i in range(1, limit):
            for j in range(i + 1, limit):
                k = np.arange(j + 1, limit)
                if len(k):
                    look(1 ^ p[i] ^ p[j] ^ p[k], k)
    return None if best is None else best + 1


def main():
    out = {}
    out["crc16"] = {
        "terms_in_G": CRC16.bit_count(),
        "divisible_by_x_plus_1": CRC16.bit_count() % 2 == 0,
        "2": shortest(CRC16, 2, 40_000),
        "4": shortest(CRC16, 4, 200),
    }
    out["crc32"] = {
        "terms_in_G": CRC32.bit_count(),
        "divisible_by_x_plus_1": CRC32.bit_count() % 2 == 0,
        "2_up_to_100000": shortest(CRC32, 2, 100_000),
        "3": shortest(CRC32, 3, 100_000),
        "4": shortest(CRC32, 4, 3_200),
        "5": shortest(CRC32, 5, 310),
    }
    # Can the 16-bit remainder name a single flipped bit of a 160-bit header?
    out["crc16"]["distinct_remainders_in_160_bits"] = len(set(powers(CRC16, 160).tolist()))
    Path(__file__).with_name("distance.json").write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
