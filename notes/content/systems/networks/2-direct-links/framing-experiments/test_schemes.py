"""Checks schemes.py against independent references.

- COBS: the `cobs` package from PyPI (pip install cobs), on edge cases and
  random inputs.
- PPP: the examples in RFC 1662 section 4.2 (0x7E is sent as 7D 5E, 0x7D as
  7D 5D, 0x01 as 7D 21 when it is in the ACCM).
- HDLC: the bit stuffing example in Peterson and Davie, section 2.3.2, and a
  brute-force check that no stuffed body contains six 1s in a row.
- Every scheme: decoding inverts encoding, and the delimiter never appears.

Run: python3 test_schemes.py
"""

import random

from cobs import cobs

from schemes import (ACCM_DEFAULT, cobs_decode, cobs_encode, hdlc_stuff, hdlc_stuff_bits,
                     hdlc_stuffed_bits, hdlc_unstuff, ppp_stuff, ppp_unstuff)


def bits(s):
    return [int(c) for c in s.replace(" ", "")]


def main():
    rng = random.Random(1)
    # RFC 1662 section 4.2 examples
    assert ppp_stuff(b"\x7e") == b"\x7d\x5e"
    assert ppp_stuff(b"\x7d") == b"\x7d\x5d"
    assert ppp_stuff(b"\x01", ACCM_DEFAULT) == b"\x7d\x21"
    assert ppp_stuff(b"\x01", 0) == b"\x01"
    assert ppp_stuff(b"\x11", 1 << 0x11) == b"\x7d\x31"
    # Peterson and Davie's bit stuffing example
    assert hdlc_stuff_bits(bits("01111110")) == bits("011111010")
    assert hdlc_stuff_bits(bits("011111111111110")) == bits("01111101111101110")
    # the PPP flag, sent LSB first, is symmetric
    assert hdlc_stuff(b"\x7e") == bits("011111010")

    edge = [b"", b"\x00", b"\x00\x00", b"\x01", b"\x11\x22\x00\x33", b"\x11\x00\x00\x00"]
    edge += [bytes(range(1, 256)), bytes([1]) * 253, bytes([1]) * 254, bytes([1]) * 255,
             bytes([1]) * 508, bytes([1]) * 254 + b"\x00", b"\x00" + bytes([1]) * 254]
    rand = [bytes(rng.choice([0, 0x7D, 0x7E, 0xFF, rng.randrange(256)]) for _ in range(rng.randrange(0, 700)))
            for _ in range(3000)]
    for data in edge + rand:
        enc = cobs_encode(data)
        assert enc == cobs.encode(data), data[:20]
        assert 0 not in enc
        assert cobs_decode(enc) == data
        for accm in (0, ACCM_DEFAULT):
            st = ppp_stuff(data, accm)
            assert 0x7E not in st and ppp_unstuff(st) == data
        hb = hdlc_stuff(data)
        assert "111111" not in "".join(map(str, hb))
        assert hdlc_unstuff(hb) == data
        assert len(hb) - 8 * len(data) == hdlc_stuffed_bits(data)
    # worst cases
    n = 1500
    assert len(ppp_stuff(b"\x7e" * n)) == 2 * n
    assert hdlc_stuffed_bits(b"\xff" * n) == 8 * n // 5
    assert len(cobs_encode(bytes([1]) * n)) - n == -(-n // 254)
    print(f"ok: {len(edge) + len(rand)} inputs")


if __name__ == "__main__":
    main()
