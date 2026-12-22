"""Reference model of the BPF ring buffer protocol, used to write the fixture
for the ringbuf-stepper figure's tests.

Producer side: __bpf_ringbuf_reserve() and bpf_ringbuf_commit() from
kernel/bpf/ringbuf.c (Linux 6.17). Consumer side: ringbuf_process_ring() from
libbpf's ringbuf.c. The data area is a byte array; record headers (a 32-bit
length word with the BUSY and DISCARD bits, then a 32-bit page offset) are
written into it at their masked positions, and the reserve and consume loops
read them back from there, as the kernel and libbpf do. Positions are 64-bit
unsigned counters.

    python3 ringbuf_ref.py > ringbuf-stepper.fixture.json
"""
import json
import random
import struct
import sys

HDR = 8
BUSY = 1 << 31
DISCARD = 1 << 30
MAX_RECORD = 0xFFFFFFFF // 4
U64 = (1 << 64) - 1
NO_WAKEUP, FORCE_WAKEUP = 1, 2


def round8(x):
    return (x + 7) & ~7


class Ring:
    def __init__(self, size):
        self.size = size
        self.mask = size - 1
        self.data = bytearray(size)
        self.producer = self.consumer = self.pending = 0

    def hdr_len(self, pos):
        return struct.unpack_from("<I", self.data, pos & self.mask)[0]

    def set_hdr(self, pos, length, pg_off=0):
        struct.pack_into("<II", self.data, pos & self.mask, length, pg_off)

    def reserve(self, size):
        if size > MAX_RECORD:
            return {"pos": None, "why": "size"}
        length = round8(size + HDR)
        if length > self.size:
            return {"pos": None, "why": "size"}
        cons = self.consumer
        pend, prod = self.pending, self.producer
        new_prod = prod + length
        while pend < prod:
            h = self.hdr_len(pend)
            if h & BUSY:
                break
            pend += round8((h & ~DISCARD) + HDR)
        self.pending = pend
        if (new_prod - cons) & U64 > self.mask:
            return {"pos": None, "why": "consumer"}
        if (new_prod - pend) & U64 > self.mask:
            return {"pos": None, "why": "pending"}
        self.set_hdr(prod, size | BUSY)
        self.producer = new_prod
        return {"pos": prod, "len": length}

    def commit(self, pos, discard, flags):
        new_len = self.hdr_len(pos) ^ BUSY
        if discard:
            new_len |= DISCARD
        struct.pack_into("<I", self.data, pos & self.mask, new_len)
        rec_pos = pos & self.mask
        cons_pos = self.consumer & self.mask
        if flags & FORCE_WAKEUP:
            return True
        return cons_pos == rec_pos and not (flags & NO_WAKEUP)

    def consume(self):
        read = skipped = 0
        stop = None
        cons = self.consumer
        while cons < self.producer:
            h = self.hdr_len(cons)
            if h & BUSY:
                stop = cons
                break
            cons += round8((h & ~(BUSY | DISCARD)) + HDR)
            if h & DISCARD:
                skipped += 1
            else:
                read += 1
            self.consumer = cons
        return {"read": read, "skipped": skipped, "stop": stop}

    def jump(self):
        self.consumer = self.producer


def sequence(rng, size):
    """One random run. Each op is a list: the op, its arguments, its result,
    then producer_pos, pending_pos and consumer_pos after it:
    ["r", size, pos or "size" | "consumer" | "pending", ...]
    ["c", pos, discard, flags, wakeup, ...]
    ["n", records read, discarded records skipped, busy pos stopped at or -1, ...]
    ["j", ...]  user space sets consumer_pos to producer_pos
    """
    ring = Ring(size)
    busy = []
    ops = []
    for _ in range(rng.randint(6, 24)):
        r = rng.random()
        if r < 0.4:
            sz = rng.choice([0, 1, 8, 13, 16, 24, 40, 56, rng.randint(0, size)])
            res = ring.reserve(sz)
            if res["pos"] is not None:
                busy.append(res["pos"])
            op = ["r", sz, res["pos"] if res["pos"] is not None else res["why"]]
        elif r < 0.75 and busy:
            pos = rng.choice(busy)
            busy.remove(pos)
            discard = int(rng.random() < 0.25)
            flags = rng.choice([0, 0, NO_WAKEUP, FORCE_WAKEUP])
            op = ["c", pos, discard, flags, int(ring.commit(pos, discard, flags))]
        elif r < 0.97:
            res = ring.consume()
            op = ["n", res["read"], res["skipped"], -1 if res["stop"] is None else res["stop"]]
        else:
            ring.jump()
            op = ["j"]
        ops.append(op + [ring.producer, ring.pending, ring.consumer])
    return {"size": size, "ops": ops}


if __name__ == "__main__":
    rng = random.Random(41009)
    cases = [sequence(rng, rng.choice([64, 128, 256])) for _ in range(400)]
    sys.stdout.write("[\n" + ",\n".join(json.dumps(c, separators=(",", ":")) for c in cases) + "\n]\n")
