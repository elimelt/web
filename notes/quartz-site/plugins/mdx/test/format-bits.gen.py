"""Independent reference values for the format-bits figure.

E5M2 is decoded through NumPy's IEEE float16: an E5M2 code is the high byte
of a float16 with the same sign, exponent width and bias. E4M3 and E2M1 are
decoded by building float32 bit patterns with struct, following the field
layouts in the OCP 8-bit floating point and Microscaling specs. INT8 is
Python's two's-complement conversion. Encoding is brute force: the nearest
representable value by exact rational distance, ties to the even code; for
E5M2 the value past the largest finite one is 2^16, so overflow rounds to
infinity as IEEE 754 does, and the other formats saturate.

Run from notes/quartz-site/plugins/mdx:
  python3 test/format-bits.gen.py > test/format-bits.fixture.json
"""

import json
import random
import struct
from fractions import Fraction

import numpy as np


def f32(bits):
    return struct.unpack(">f", struct.pack(">I", bits))[0]


def e5m2(code):
    return float(np.array([code << 8], dtype=np.uint16).view(np.float16)[0])


def small_float(code, ebits, mbits, bias, nan_all_ones):
    sign = (code >> (ebits + mbits)) & 1
    e = (code >> mbits) & ((1 << ebits) - 1)
    m = code & ((1 << mbits) - 1)
    if nan_all_ones and e == (1 << ebits) - 1 and m == (1 << mbits) - 1:
        return float("nan")
    if e == 0:
        # A subnormal: m * 2^(1 - bias - mbits), built as a float32 normal number.
        if m == 0:
            return -0.0 if sign else 0.0
        k = m.bit_length() - 1  # leading one of m
        exp32 = (1 - bias - mbits + k) + 127
        frac = (m - (1 << k)) << (23 - k)
        return f32((sign << 31) | (exp32 << 23) | frac)
    return f32((sign << 31) | ((e - bias + 127) << 23) | (m << (23 - mbits)))


def int8(code):
    return code - 256 if code >= 128 else code


FORMATS = {
    "e4m3": (8, lambda c: small_float(c, 4, 3, 7, True)),
    "e5m2": (8, e5m2),
    "e2m1": (4, lambda c: small_float(c, 2, 1, 1, False)),
    "int8": (8, int8),
}


def as_json(v):
    if v != v:
        return "nan"
    if v in (float("inf"), float("-inf")):
        return "inf" if v > 0 else "-inf"
    if v == 0 and str(v).startswith("-"):
        return "-0"
    return v


def nearest(fid, decode, nbits, x):
    """Brute force round-to-nearest-even over every code with x's sign."""
    xs = Fraction(x)
    cands = []
    for c in range(1 << nbits):
        v = decode(c)
        if v != v or v in (float("inf"), float("-inf")):
            continue
        if fid != "int8" and (c >> (nbits - 1)) != (1 if x < 0 else 0):
            continue
        cands.append((c, Fraction(v)))
    if fid == "e5m2":
        cands.append((0xFC if x < 0 else 0x7C, Fraction(-(2**16) if x < 0 else 2**16)))
    best = min(abs(xs - v) for _, v in cands)
    ties = sorted(c for c, v in cands if abs(xs - v) == best)
    if len(ties) > 1:
        even = [c for c in ties if c % 2 == 0]
        return even[0]
    return ties[0]


rng = random.Random(20261222)
out = {}
for fid, (nbits, decode) in FORMATS.items():
    values = [as_json(decode(c)) for c in range(1 << nbits)]
    finite = sorted({float(v) for v in values if not isinstance(v, str) and v >= 0})
    xs = []
    top = finite[-1]
    for _ in range(300):
        kind = rng.random()
        if kind < 0.5:
            x = rng.uniform(-top * 1.2, top * 1.2)
        else:
            x = (1 if rng.random() < 0.5 else -1) * 2 ** rng.uniform(-18, 18)
        xs.append(x)
    # Exact midpoints between neighbours exercise the tie rule.
    for a, b in zip(finite, finite[1:]):
        xs.append((a + b) / 2)
        xs.append(-(a + b) / 2)
    xs.append(top * 1.5)
    out[fid] = {
        "values": values,
        "encode": [[x, nearest(fid, decode, nbits, x)] for x in xs],
    }
print(json.dumps(out))
