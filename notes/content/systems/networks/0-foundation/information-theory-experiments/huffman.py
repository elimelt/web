"""Huffman's code for the symbols of a message."""

import heapq
from collections import Counter


def huffman(message):
    """A codeword for each symbol of the message."""
    counts = Counter(message).items()
    trees = [(n, i, {s: ""})
             for i, (s, n) in enumerate(counts)]
    heapq.heapify(trees)
    while len(trees) > 1:
        n1, _, rarest = heapq.heappop(trees)
        n2, i, second = heapq.heappop(trees)
        joined = {s: "0" + c for s, c in rarest.items()}
        joined |= {s: "1" + c for s, c in second.items()}
        heapq.heappush(trees, (n1 + n2, i, joined))
    return trees[0][2]
