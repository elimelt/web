"""Checks cobs_stream.py, the listing in the note, against the `cobs` package.

The two differ in one case the paper allows both ways: when a message ends
with a full run of 254 nonzero bytes, the listing adds a code byte 01 and the
package leaves it out. Each decoder reads both.

Run: python3 test_cobs_stream.py   (needs pip install cobs)
"""

import random

from cobs import cobs

from cobs_stream import decode, encode, receive


def ends_full(m):
    tail = m.split(b"\0")[-1]
    return len(tail) > 0 and len(tail) % 254 == 0


def main():
    rng = random.Random(2)
    ones = lambda n: b"\1" * n
    msgs = [b"", b"\0", b"\0\0", b"\x11\0\0\x22", ones(253), ones(254), ones(255), ones(508), ones(254) + b"\0", b"\0" + ones(254)]
    msgs += [bytes(rng.choice((0, 1, rng.randrange(256))) for _ in range(rng.randrange(900))) for _ in range(2000)]
    msgs += [bytes(rng.randrange(1, 256) for _ in range(rng.randrange(900))) for _ in range(1000)]
    for m in msgs:
        wire = encode(m)
        assert wire.index(0) == len(wire) - 1
        body, ref = wire[:-1], cobs.encode(m)
        assert body == (ref + b"\1" if ends_full(m) else ref), m[:9]
        assert decode(body) == decode(ref) == m
        # one byte, plus at most one for every 254
        assert len(body) - len(m) <= 1 + len(m) // 254
    assert encode(b"\5\0\0\x2a") == bytes.fromhex("0205 01 02 2a 00")
    assert receive(b"".join(map(encode, msgs))) == msgs
    # any change of one bit inside a frame costs that frame, or splits it
    for _ in range(20000):
        sent = [bytes(rng.randrange(4) for _ in range(rng.randrange(1, 12))) for _ in range(5)]
        wire = bytearray(b"".join(map(encode, sent)))
        wire[rng.randrange(len(wire))] ^= 1 << rng.randrange(8)
        got = receive(bytes(wire))
        head = next((i for i, (a, b) in enumerate(zip(sent, got)) if a != b), min(len(sent), len(got)))
        tail = next((i for i, (a, b) in enumerate(zip(sent[::-1], got[::-1])) if a != b), min(len(sent), len(got)))
        assert head + tail >= 3, (sent, got)
    print(f"ok: {len(msgs)} messages, 20000 damaged streams")


if __name__ == "__main__":
    main()
