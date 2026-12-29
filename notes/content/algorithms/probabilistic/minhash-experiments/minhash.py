import hashlib
import re
from collections import defaultdict
from itertools import combinations

import numpy as np


def phrases(text, w=5):
    words = re.findall(r"\w+", text.lower())
    return {" ".join(words[i:i + w])
            for i in range(len(words) - w + 1)}


def mix(z):  # splitmix64: scrambles 64 bits
    z = (z ^ z >> 30) * 0xBF58476D1CE4E5B9
    z = (z ^ z >> 27) * 0x94D049BB133111EB
    return z ^ z >> 31


def signature(phrases, k=256, seed=0):
    # fails without phrases: drop pages under five words
    digests = [hashlib.blake2b(p.encode(), digest_size=8)
               .digest() for p in phrases]
    h = np.frombuffer(b"".join(digests), "<u8")
    rng = np.random.default_rng(seed)
    seeds = rng.integers(2**64, size=k, dtype=np.uint64)
    # one line of k numbers per phrase, then the smallest
    return mix(h[:, None] ^ seeds).min(axis=0)


def candidates(signatures, b, r):
    pairs = set()
    for i in range(0, b * r, r):
        bucket = defaultdict(list)
        for page, s in enumerate(signatures):
            bucket[s[i:i + r].tobytes()].append(page)
        for pages in bucket.values():
            pairs.update(combinations(pages, 2))
    return pairs


def largest_band(k, J, found=0.99):
    """Largest band that still finds pairs at J."""
    return max(r for r in range(1, k + 1)
               if 1 - (1 - J**r)**(k // r) >= found)
