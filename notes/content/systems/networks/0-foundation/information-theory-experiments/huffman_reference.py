"""Independent Huffman reference for the HuffmanBuilder figure's tests.

Builds code lengths with heapq and the figure's tie-breaking rule (leaves
numbered by (count, code point), merged nodes numbered after them, the two
smallest (weight, id) pairs merged first), and writes a fixture with the
symbol counts, the expected code length of each symbol, the entropy and the
average length. Cases: the figure's preset texts, seeded random texts, and
the byte counts of the files measured in entropy_vs_compressors.py.

    python3 -I huffman_reference.py PRESETS.json FILE... > huffman-builder.fixture.json
"""

import heapq
import json
import math
import random
import sys
from collections import Counter


def lengths_for(counts: dict) -> dict:
    leaves = sorted(counts.items(), key=lambda kv: (kv[1], kv[0]))
    if len(leaves) == 1:
        return {leaves[0][0]: 1}
    heap = [(c, i) for i, (_, c) in enumerate(leaves)]
    heapq.heapify(heap)
    parent = {}
    nxt = len(leaves)
    while len(heap) > 1:
        w1, a = heapq.heappop(heap)
        w2, b = heapq.heappop(heap)
        parent[a] = parent[b] = nxt
        heapq.heappush(heap, (w1 + w2, nxt))
        nxt += 1
    out = {}
    for i, (sym, _) in enumerate(leaves):
        d, node = 0, i
        while node in parent:
            node = parent[node]
            d += 1
        out[sym] = d
    return out


def case(name, counts):
    lens = lengths_for(counts)
    n = sum(counts.values())
    syms = sorted(counts)
    return {
        "name": name,
        "symbols": syms,
        "counts": [counts[s] for s in syms],
        "lengths": [lens[s] for s in syms],
        "entropy": sum(c / n * math.log2(n / c) for c in counts.values()),
        "average": sum(counts[s] * lens[s] for s in syms) / n,
    }


def main(presets_path, files):
    cases = []
    for p in json.load(open(presets_path)):
        cases.append(case("preset:" + p["id"], {ord(ch): c for ch, c in Counter(p["text"]).items()}))
    rng = random.Random(461)
    for t in range(40):
        alphabet = rng.randint(1, 60)
        skew = rng.choice([0.0, 0.5, 1.0, 2.0])
        weights = [1.0 / (r + 1) ** skew for r in range(alphabet)]
        text = rng.choices([chr(97 + (r % 26)) if r < 26 else chr(0x100 + r) for r in range(alphabet)], weights, k=rng.randint(1, 3000))
        cases.append(case(f"random:{t}", {ord(ch): c for ch, c in Counter(text).items()}))
    for f in files:
        data = open(f, "rb").read()
        cases.append(case("file:" + f.rsplit("/", 1)[-1], dict(Counter(data))))
    json.dump(cases, sys.stdout)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:])
