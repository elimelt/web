"""Set-associative cache simulator with 3C miss classification (Hill 1987).

Replays a binary trace written by lackey2bin.py (<base>.addr uint64,
<base>.op uint8, <base>.size uint8) through one cache and reports hits and
misses, each miss classified as

  compulsory  first reference to the block (misses in an infinite cache),
  capacity    not compulsory, and a fully associative LRU cache of the same
              number of blocks also misses,
  conflict    not compulsory, and the fully associative LRU cache hits.

The cache is write-allocate, so loads, stores and modifies are treated alike,
and a modify ('M') is one access, as in Cachegrind. An access that straddles
two blocks touches both and is a miss if either misses, also as in Cachegrind.
Replacement is LRU, FIFO or random (mulberry32, the generator the figure uses,
so the two choose the same victims).

This is the independent reference for the figure's TypeScript model:
written separately, with OrderedDicts in place of the model's arrays.

  python3 sim3c.py TRACE_BASE SIZE WAYS BLOCK [lru|fifo|random] [SEED]
  (WAYS = 0 means fully associative)
"""
import array
import json
import sys
from collections import OrderedDict


def mulberry32(seed):
    a = seed & 0xFFFFFFFF

    def nxt():
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF
        t = a
        t = ((t ^ (t >> 15)) * (t | 1)) & 0xFFFFFFFF
        t ^= (t + (((t ^ (t >> 7)) * (t | 61)) & 0xFFFFFFFF)) & 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296

    return nxt


class Cache:
    def __init__(self, size, ways, block, policy="lru", seed=1):
        lines = size // block
        self.ways = ways or lines
        self.nsets = lines // self.ways
        self.block = block
        self.policy = policy
        self.sets = [OrderedDict() for _ in range(self.nsets)]  # tag -> way
        self.rand = mulberry32(seed)

    def access(self, blk):
        s = self.sets[blk % self.nsets]
        if blk in s:
            if self.policy == "lru":
                s.move_to_end(blk)
            return True
        if len(s) < self.ways:
            s[blk] = len(s)  # fill the lowest free way
        else:
            if self.policy == "random":
                victim_way = int(self.rand() * self.ways)
                victim = next(t for t, w in s.items() if w == victim_way)
            else:  # lru and fifo both evict the oldest entry in the dict
                victim = next(iter(s))
            way = s.pop(victim)
            s[blk] = way
        return False


class FullyAssocLRU:
    def __init__(self, lines):
        self.lines = lines
        self.d = OrderedDict()

    def access(self, blk):
        if blk in self.d:
            self.d.move_to_end(blk)
            return True
        if len(self.d) >= self.lines:
            self.d.popitem(last=False)
        self.d[blk] = True
        return False


def simulate(addrs, sizes, size, ways, block, policy="lru", seed=1):
    cache = Cache(size, ways, block, policy, seed)
    fa = FullyAssocLRU(size // block)
    seen = set()
    shift = block.bit_length() - 1
    out = {"accesses": 0, "hits": 0, "compulsory": 0, "capacity": 0, "conflict": 0}
    for a, z in zip(addrs, sizes):
        b1 = a >> shift
        b2 = (a + max(z, 1) - 1) >> shift
        blocks = (b1,) if b1 == b2 else (b1, b2)
        hit = True
        fahit = True
        first = False
        for b in blocks:
            if not cache.access(b):
                hit = False
            if not fa.access(b):
                fahit = False
            if b not in seen:
                seen.add(b)
                first = True
        out["accesses"] += 1
        if hit:
            out["hits"] += 1
        elif first:
            out["compulsory"] += 1
        elif not fahit:
            out["capacity"] += 1
        else:
            out["conflict"] += 1
    return out


def load(base):
    addrs = array.array("Q")
    sizes = array.array("B")
    with open(base + ".addr", "rb") as f:
        addrs.frombytes(f.read())
    with open(base + ".size", "rb") as f:
        sizes.frombytes(f.read())
    return addrs, sizes


if __name__ == "__main__":
    base, size, ways, block = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
    policy = sys.argv[5] if len(sys.argv) > 5 else "lru"
    seed = int(sys.argv[6]) if len(sys.argv) > 6 else 1
    addrs, sizes = load(base)
    r = simulate(addrs, sizes, size, ways, block, policy, seed)
    r.update(trace=base.rsplit("/", 1)[-1], size=size, ways=ways, block=block, policy=policy)
    print(json.dumps(r))
