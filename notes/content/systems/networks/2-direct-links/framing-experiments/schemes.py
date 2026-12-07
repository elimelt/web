"""Reference implementations of the framing schemes in the framing note.

Each encoder returns the frame body as it travels between two delimiters
(the delimiters themselves are not included), and each decoder inverts it.

- PPP byte stuffing, RFC 1662 section 4.2: every octet in the escape set is
  sent as 0x7D followed by the octet XOR 0x20. The set is 0x7D, 0x7E and the
  control characters 0x00-0x1F whose bit is set in the async control
  character map (ACCM). The default ACCM on asynchronous links is 0xFFFFFFFF.
- HDLC bit stuffing, RFC 1662 section 5: octets go out least significant bit
  first, and a 0 is inserted after every five contiguous 1s.
- COBS (Cheshire and Baker, 1999): the packet plus a phantom trailing zero is
  cut at each zero byte into blocks of at most 254 nonzero bytes, and each
  block is sent as a code byte (its length + 1) followed by its bytes, so the
  encoding holds no zero byte and 0x00 can delimit frames.
"""

from __future__ import annotations

FLAG, ESC = 0x7E, 0x7D
ACCM_DEFAULT = 0xFFFFFFFF


def escape_set(accm: int) -> set[int]:
    return {FLAG, ESC} | {c for c in range(32) if (accm >> c) & 1}


def ppp_stuff(data: bytes, accm: int = 0) -> bytes:
    esc = escape_set(accm)
    out = bytearray()
    for b in data:
        if b in esc:
            out += bytes((ESC, b ^ 0x20))
        else:
            out.append(b)
    return bytes(out)


def ppp_unstuff(wire: bytes) -> bytes:
    out, it = bytearray(), iter(wire)
    for b in it:
        if b == FLAG:
            raise ValueError("flag inside a frame body")
        out.append(next(it) ^ 0x20 if b == ESC else b)
    return bytes(out)


def bits_lsb_first(data: bytes) -> list[int]:
    return [(b >> i) & 1 for b in data for i in range(8)]


def hdlc_stuff_bits(bits: list[int]) -> list[int]:
    out, ones = [], 0
    for bit in bits:
        out.append(bit)
        ones = ones + 1 if bit else 0
        if ones == 5:
            out.append(0)
            ones = 0
    return out


def hdlc_stuff(data: bytes) -> list[int]:
    return hdlc_stuff_bits(bits_lsb_first(data))


def hdlc_unstuff(bits: list[int]) -> bytes:
    out, ones, skip = [], 0, False
    for bit in bits:
        if skip:
            if bit:
                raise ValueError("six 1s inside a frame body")
            skip = False
            continue
        out.append(bit)
        ones = ones + 1 if bit else 0
        if ones == 5:
            skip, ones = True, 0
    if len(out) % 8:
        raise ValueError("body is not a whole number of octets")
    return bytes(sum(out[i + k] << k for k in range(8)) for i in range(0, len(out), 8))


def hdlc_stuffed_bits(data: bytes) -> int:
    """Number of bits that stuffing inserts (fast path for long inputs)."""
    n, ones = 0, 0
    for b in data:
        for i in range(8):
            if (b >> i) & 1:
                ones += 1
                if ones == 5:
                    n, ones = n + 1, 0
            else:
                ones = 0
    return n


def cobs_encode(data: bytes) -> bytes:
    out = bytearray([0])
    code_at, code, flushed = 0, 1, False
    for b in data:
        flushed = False
        if b:
            out.append(b)
            code += 1
        if not b or code == 0xFF:
            out[code_at] = code
            code_at, code = len(out), 1
            out.append(0)
            flushed = b != 0
    if flushed:
        # The data ended with a full block of 254 nonzero bytes: the phantom
        # trailing zero needs no block of its own (as in the cobs package).
        del out[code_at]
    else:
        out[code_at] = code
    return bytes(out)


def cobs_decode(wire: bytes) -> bytes:
    out, i = bytearray(), 0
    while i < len(wire):
        code = wire[i]
        if code == 0 or i + code > len(wire):
            raise ValueError("bad COBS code")
        out += wire[i + 1 : i + code]
        i += code
        if code < 0xFF and i < len(wire):
            out.append(0)
    return bytes(out)
