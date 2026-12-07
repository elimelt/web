"""Empirical byte entropy of real files against what general-purpose compressors achieve.

For each file: order-k empirical entropy H_k (k = 0..5) in bits per byte, the
average length of an order-0 Huffman code for the file's own byte counts, and
the compressed size, in bits per input byte, from gzip -9, bzip2 -9, xz -9
(command-line tools), zstd level 19 and brotli quality 11 (Python bindings).

    python3 -I entropy_vs_compressors.py FILE... > results.json

Needs numpy, zstandard and brotli. Compressed sizes are deterministic; run it
twice and diff to confirm.
"""

import heapq
import json
import math
import subprocess
import sys

import brotli
import numpy as np
import zstandard

KMAX = 5


def order_k_entropy(data: np.ndarray, k: int) -> float:
    """H_k = (1/n) * sum over contexts c and next bytes x of n_cx * log2(n_c / n_cx).

    Contexts are the k bytes before each position; the first k bytes have no
    full context and are skipped, so n = len(data) - k.
    """
    n = len(data) - k
    ctx = np.zeros(n, dtype=np.int64)
    for j in range(k):
        ctx = (ctx << 8) | data[j : j + n].astype(np.int64)
    pair = (ctx << 8) | data[k:].astype(np.int64)
    _, n_cx = np.unique(pair, return_counts=True)
    _, n_c = np.unique(ctx, return_counts=True)
    # sum n_cx log2 n_c over pairs equals sum n_c log2 n_c over contexts.
    total = float(np.sum(n_c * np.log2(n_c))) - float(np.sum(n_cx * np.log2(n_cx)))
    return total / n


def huffman_lengths(counts):
    """Code lengths of a Huffman code for positive counts (heap of (weight, id, symbols))."""
    heap = [(w, i, [i]) for i, w in enumerate(counts)]
    heapq.heapify(heap)
    depth = [0] * len(counts)
    if len(heap) == 1:
        return [1]
    nxt = len(counts)
    while len(heap) > 1:
        w1, _, s1 = heapq.heappop(heap)
        w2, _, s2 = heapq.heappop(heap)
        for s in s1 + s2:
            depth[s] += 1
        heapq.heappush(heap, (w1 + w2, nxt, s1 + s2))
        nxt += 1
    return depth


def cli(cmd, raw: bytes) -> int:
    return len(subprocess.run(cmd, input=raw, stdout=subprocess.PIPE, check=True).stdout)


def main(paths):
    out = {
        "versions": {
            "gzip": subprocess.run(["gzip", "--version"], capture_output=True, text=True).stdout.splitlines()[0],
            "bzip2": subprocess.run(["bzip2", "--help"], capture_output=True, text=True).stderr.splitlines()[0],
            "xz": subprocess.run(["xz", "--version"], capture_output=True, text=True).stdout.splitlines()[0],
            "zstd": "zstandard %s (libzstd %s)" % (zstandard.__version__, ".".join(map(str, zstandard.ZSTD_VERSION))),
            "brotli": "brotli %s" % brotli.__version__,
            "numpy": np.__version__,
        },
        "files": [],
    }
    for path in paths:
        raw = open(path, "rb").read()
        data = np.frombuffer(raw, dtype=np.uint8)
        n = len(raw)
        counts = np.bincount(data, minlength=256)
        nz = [int(c) for c in counts if c]
        lengths = huffman_lengths(nz)
        huff_bits = sum(c * l for c, l in zip(nz, lengths))
        sizes = {
            "gzip -9": cli(["gzip", "-9", "-c"], raw),
            "bzip2 -9": cli(["bzip2", "-9", "-c"], raw),
            "xz -9": cli(["xz", "-9", "-c"], raw),
            "zstd -19": len(zstandard.ZstdCompressor(level=19).compress(raw)),
            "brotli -q 11": len(brotli.compress(raw, quality=11)),
        }
        out["files"].append(
            {
                "file": path.rsplit("/", 1)[-1],
                "bytes": n,
                "distinct_bytes": len(nz),
                "H": {str(k): round(order_k_entropy(data, k), 4) for k in range(KMAX + 1)},
                "huffman_bits_per_byte": round(huff_bits / n, 4),
                "huffman_max_length": max(lengths),
                "compressed_bytes": sizes,
                "bits_per_byte": {k: round(8 * v / n, 4) for k, v in sizes.items()},
            }
        )
        print(path, file=sys.stderr)
    json.dump(out, sys.stdout, indent=1)
    print()


if __name__ == "__main__":
    main(sys.argv[1:])
