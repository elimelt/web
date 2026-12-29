"""Checks the printed receivers against codes.py and brute force. Run: python3 test_checks.py"""

import itertools
import random
import re
from pathlib import Path

import checks
import codes

HEADER = bytes.fromhex("45000239c8c3400040060dd0ac100501ac10050a")


def words(b):
    return [int.from_bytes(b[i:i + 2], "big") for i in range(0, len(b), 2)]


def bits(b):
    return [(byte >> (7 - i)) & 1 for byte in b for i in range(8)]


def test_checksum():
    assert checks.checksum_ok(words(HEADER))
    rng = random.Random(1)
    for _ in range(3000):
        b = rng.randbytes(20)
        assert checks.checksum_ok(words(b)) == codes.checksum_ok(b)
        fixed = b[:18] + codes.internet_checksum(b[:18]).to_bytes(2, "big")
        assert checks.checksum_ok(words(fixed))


def test_crc():
    rng = random.Random(2)
    gen = [int(c) for c in f"{checks.G:b}"]
    assert len(gen) == 17
    for _ in range(500):
        data = rng.randbytes(rng.randrange(1, 40))
        # CRC-16/XMODEM is this division with 16 zeros appended.
        good = data + codes.crc16_ccitt(data).to_bytes(2, "big")
        assert checks.crc_ok(bits(good))
        bad = bytearray(good)
        bad[rng.randrange(len(bad))] ^= rng.randrange(1, 256)
        assert not checks.crc_ok(bits(bad))


def test_hamming():
    data_places = [p for p in range(16) if p & (p - 1)]
    good = []
    for v in range(2048):
        w = [0] * 16
        for i, p in enumerate(data_places):
            w[p] = v >> i & 1
        checks.protect(w)
        assert checks.syndrome(w) == 0
        assert w[1:] == codes.hamming_encode([w[p] for p in data_places])
        good.append(tuple(w))
    for w in random.Random(3).sample(good, 100):
        for p in range(1, 16):
            bad = list(w)
            bad[p] ^= 1
            checks.repair(bad)
            assert tuple(bad) == w
        for a, b in itertools.combinations(range(1, 16), 2):
            bad = list(w)
            bad[a] ^= 1
            bad[b] ^= 1
            checks.repair(bad)
            assert tuple(bad) in good and tuple(bad) != w


def long_division(bits_, gen):
    """The division written out by hand, as the note prints it."""
    work, k, out = [int(c) for c in bits_], len(gen) - 1, [bits_]
    for i in range(len(work) - k):
        if work[i]:
            work = [b ^ (int(gen[j - i]) if i <= j <= i + k else 0) for j, b in enumerate(work)]
            out.append(" " * i + gen)
            rest = "".join(map(str, work))
            out.append(" " * (i + 1) + rest[i + 1:])
    return out


def test_long_division_in_the_note():
    note = Path(__file__).parent.with_name("errors.mdx")
    want = "\n".join(long_division("11010011011", "1011"))
    print(want)
    if note.exists():
        assert want in note.read_text(), "the worked division in the note is not this one"


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
