"""The page's listing on the puzzle's words, then with 8-bit fingerprints on 10,000 keys."""
import hashlib

from puzzle_check import W, bit
from xor_filter import build

value, stuck = build(lambda w: w, bit, W)
assert not stuck and all(value[w[0]] ^ value[w[1]] ^ value[w[2]] == bit(w) for w in W)
print("puzzle", value)
value, stuck = build(lambda w: w, bit, W + ["not"])
assert value is None and len(stuck) == 7

N, ABSENT = 10_000, 200_000
THIRD = int(1.25 * N) // 3


def digest(key, seed):
    return int.from_bytes(hashlib.blake2b(f"{seed}:{key}".encode(), digest_size=16).digest(), "little")


for seed in range(20):
    def cells(key):
        h = digest(key, seed)
        return [i * THIRD + (h >> 32 * i & 0xFFFFFFFF) * THIRD // 2**32 for i in range(3)]

    def fingerprint(key):
        return digest(key, seed) >> 96 & 255

    value, stuck = build(cells, fingerprint, range(N))
    if value is not None:
        break


def passes(key):
    a, b, c = (value.get(cell, 0) for cell in cells(key))
    return a ^ b ^ c == fingerprint(key)


assert all(map(passes, range(N)))
wrong = sum(map(passes, range(N, N + ABSENT)))
print(f"{N} keys, tries {seed + 1}, bits per key {8 * 3 * THIRD / N:.2f}, "
      f"absent keys passed {wrong / ABSENT:.4%}, expected {1 / 256:.4%}")
