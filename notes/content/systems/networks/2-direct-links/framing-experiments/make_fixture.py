"""Writes the reference vectors that the note's figures are tested against
(src/figures/systems/networks/2-direct-links/framing/reference.json).

COBS encodings come from the `cobs` package on PyPI; PPP and HDLC from
schemes.py (itself checked against RFC 1662's examples by test_schemes.py);
FCS-16 from a port of the table-driven code in RFC 1662 appendix C.

Run: python3 make_fixture.py
"""

import json
import random
from pathlib import Path

from cobs import cobs

from schemes import ACCM_DEFAULT, hdlc_stuff, ppp_stuff

# RFC 1662 appendix C.2: fcstab built from the reversed polynomial 0x8408.
FCSTAB = []
for b in range(256):
    v = b
    for _ in range(8):
        v = (v >> 1) ^ 0x8408 if v & 1 else v >> 1
    FCSTAB.append(v & 0xFFFF)


def pppfcs16(fcs, data):
    for b in data:
        fcs = (fcs >> 8) ^ FCSTAB[(fcs ^ b) & 0xFF]
    return fcs


def main():
    rng = random.Random(461)
    inputs = [b"", b"\x00", b"\x7e", b"\x7d", b"\xff" * 8, b"cd ~/{a,b}", bytes(range(256)),
              b"\x01" * 254, b"\x01" * 255, b"\x01" * 254 + b"\x00", b"\x00" * 5]
    for i in range(106):
        n = rng.randrange(0, 40) if i < 100 else rng.randrange(250, 520)
        inputs.append(bytes(rng.choice([0, 0x7D, 0x7E, 0xFF, 0x1F, rng.randrange(256)]) for _ in range(n)))
    cases = []
    for d in inputs:
        cases.append({
            "data": d.hex(),
            "cobs": cobs.encode(d).hex(),
            "ppp0": ppp_stuff(d, 0).hex(),
            "pppdef": ppp_stuff(d, ACCM_DEFAULT).hex(),
            "hdlc": "".join(map(str, hdlc_stuff(d))) if len(d) <= 64 else None,
            "fcs16": pppfcs16(0xFFFF, d),
        })
    out = Path(__file__).resolve().parents[5] / "src/figures/systems/networks/2-direct-links/framing/reference.json"
    out.write_text(json.dumps({"source": "notes/content/systems/networks/2-direct-links/framing-experiments/make_fixture.py", "cases": cases}) + "\n")
    print(out, len(cases), out.stat().st_size)


if __name__ == "__main__":
    main()
