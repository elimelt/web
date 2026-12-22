# Key list for the HllSets figure in hyperloglog-count-min.mdx.
# Reads the hour of English Wikipedia (desktop) pageviews ending 13:00 UTC on
# 2026-03-04, ranks pages by views (ties by title), keeps the top N, and
# hashes each key "en <title>" with MurmurHash64A and seed 0x9747b28c, exactly
# as prep.c does. The figure needs only the high 32 bits of each hash; they are
# stored little-endian and base64-encoded, in rank order.
#   python3 hll_sets_keys.py pageviews-20260304-130000.gz > hll_sets_keys.json
import base64, gzip, json, struct, sys

N = 20000
MASK = (1 << 64) - 1

def murmur64a(data: bytes, seed: int) -> int:
    m, r = 0xC6A4A7935BD1E995, 47
    h = (seed ^ (len(data) * m)) & MASK
    nb = len(data) // 8
    for i in range(nb):
        k = int.from_bytes(data[8 * i:8 * i + 8], "little")
        k = (k * m) & MASK; k ^= k >> r; k = (k * m) & MASK
        h ^= k; h = (h * m) & MASK
    tail = data[8 * nb:]
    if tail:
        for i in range(len(tail) - 1, -1, -1):
            h ^= tail[i] << (8 * i)
        h = (h * m) & MASK
    h ^= h >> r; h = (h * m) & MASK; h ^= h >> r
    return h

views = {}
with gzip.open(sys.argv[1], "rb") as f:
    for line in f:
        parts = line.rstrip(b"\n").split(b" ")
        if len(parts) < 3 or parts[0] != b"en":
            continue
        c = int(parts[2])
        if c:
            views[parts[1]] = views.get(parts[1], 0) + c
ranked = sorted(views.items(), key=lambda kv: (-kv[1], kv[0]))[:N]
hashes = [murmur64a(b"en " + t, 0x9747B28C) or 1 for t, _ in ranked]
packed = b"".join(struct.pack("<I", h >> 32) for h in hashes)
out = {
    "source": "pageviews-20260304-130000.gz, domain en, top pages by views",
    "pages": len(views),
    "n": len(ranked),
    "views": [ranked[i][1] for i in (0, 9, 99, 999, 9999, len(ranked) - 1)],
    "hi32": base64.b64encode(packed).decode(),
}
json.dump(out, sys.stdout)
print()
