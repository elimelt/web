import re
from collections import defaultdict
from hashlib import blake2b
from itertools import combinations

import numpy as np


def phrases(text, w=5):
    text = text.lower()
    words = re.findall(r"\w+", text)
    starts = range(len(words) - w + 1)
    return {" ".join(words[i:i + w])
            for i in starts}


def mix(z):  # splitmix64, a scrambler
    z = (z ^ z >> 30) * 0xBF58476D1CE4E5B9
    z = (z ^ z >> 27) * 0x94D049BB133111EB
    return z ^ z >> 31


def signature(phrases, k=256, seed=0):
    # needs a page of five words or more
    hashed = b"".join(
        blake2b(p.encode(), digest_size=8)
        .digest() for p in phrases)
    h = np.frombuffer(hashed, "<u8")
    rng = np.random.default_rng(seed)
    seeds = rng.integers(2**64, size=k,
                         dtype=np.uint64)
    # a row per phrase, a column per seed
    numbers = mix(h[:, None] ^ seeds)
    return numbers.min(axis=0)


def candidates(sigs, b, r):
    pairs = set()
    for i in range(0, b * r, r):
        bucket = defaultdict(list)
        for page, s in enumerate(sigs):
            key = s[i:i + r].tobytes()
            bucket[key].append(page)
        for pages in bucket.values():
            new = combinations(pages, 2)
            pairs.update(new)
    return pairs


def largest_band(k, J, found=0.99):
    def chance(r):
        return 1 - (1 - J**r)**(k // r)

    return max(r for r in range(1, k + 1)
               if chance(r) >= found)
