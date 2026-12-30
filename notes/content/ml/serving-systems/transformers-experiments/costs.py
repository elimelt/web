"""What each line of a config costs: every number the note prints.

  python3 costs.py            # the note's numbers
  python3 costs.py --json     # cases for the figure's test

Parameters are counted by listing the shape of every tensor, not by a formula.
The figure in the page uses a formula, and its test compares the two.
"""
import json
import math
import sys

CONFIGS = {  # width, layers, heads, key-value heads, feed-forward, vocabulary, tied
    "Llama 2 7B": (4096, 32, 32, 32, 11008, 32000, False),
    "Llama 2 70B": (8192, 80, 64, 8, 28672, 32000, False),
    "Llama 3 8B": (4096, 32, 32, 8, 14336, 128256, False),
    "Llama 3 70B": (8192, 80, 64, 8, 28672, 128256, False),
}
# Bytes at 2 per parameter: metadata.total_size in each model's safetensors
# index, less the RoPE frequencies that the Llama 2 files also store
# (layers x head size / 2 numbers of 4 bytes).
PUBLISHED = {
    "Llama 2 7B": 13_476_839_424 - 32 * 64 * 4,
    "Llama 2 70B": 137_953_316_864 - 80 * 64 * 4,
    "Llama 3 8B": 16_060_522_496,
    "Llama 3 70B": 141_107_412_992,
}
# NVIDIA's data sheet for the SXM module: bytes read a second, 16-bit
# operations a second (dense, half of the 1,979 trillion it lists), bytes held.
H100_BYTES = 3.35e12
H100_OPS = 989e12
H100_HOLDS = 80e9


def tensors(d, L, H, KV, ff, V, tied):
    hd = d // H
    yield "vocabulary in", (V, d)
    for _ in range(L):
        yield "norm", (d,)
        yield "attention", (H * hd, d)   # q
        yield "attention", (KV * hd, d)  # k
        yield "attention", (KV * hd, d)  # v
        yield "attention", (d, H * hd)   # o
        yield "norm", (d,)
        yield "feed-forward", (ff, d)    # gate
        yield "feed-forward", (ff, d)    # up
        yield "feed-forward", (d, ff)    # down
    yield "norm", (d,)
    if not tied:
        yield "vocabulary out", (V, d)


def cost(d, L, H, KV, ff, V, tied, width=2):
    parts = dict.fromkeys(["feed-forward", "attention", "vocabulary in", "vocabulary out", "norm"], 0)
    for part, shape in tensors(d, L, H, KV, ff, V, tied):
        parts[part] += math.prod(shape) * width
    total = sum(parts.values())
    kv = 2 * L * KV * (d // H) * width
    read = total - (0 if tied else parts["vocabulary in"])
    return dict(parts=parts, total=total, kv=kv, read=read)


def main():
    for name, c in CONFIGS.items():
        r = cost(*c)
        assert r["total"] == PUBLISHED[name], name
        share = "  ".join(f"{k} {v / r['total']:.1%}" for k, v in r["parts"].items())
        print(f"{name}: {r['total'] // 2:,} parameters, {r['total'] / 1e9:.1f} GB (the published tensors add up to the same bytes)")
        print(f"   {share}")
        print(f"   K,V {r['kv'] / 1024:g} KiB a token; a step reads {r['read'] / 1e9:.1f} GB of weights, {r['read'] / H100_BYTES * 1e3:.2f} ms; as much K,V at {r['read'] / r['kv']:,.0f} tokens")
    print("\nLlama 3 8B with one line changed")
    base = CONFIGS["Llama 3 8B"]
    for what, at, value in [("key-value heads 32", 3, 32), ("heads 64", 2, 64), ("feed-forward doubled", 4, 28672), ("layers doubled", 1, 64), ("width doubled", 0, 8192), ("vocabulary doubled", 5, 256512), ("tied", 6, True)]:
        c = list(base)
        c[at] = value
        r = cost(*c)
        print(f"   {what}: {r['total'] / 1e9:.1f} GB ({r['total'] / cost(*base)['total'] - 1:+.1%}), {r['kv'] / 1024:g} KiB a token")
    r = cost(*base)
    print("\nOne step of Llama 3 8B, 4,096 tokens in each conversation")
    for n in (1, 8, 28, 119):
        kv = n * 4096 * r["kv"]
        print(f"   {n} conversations: weights {r['read'] / 1e9:.1f} GB + K,V {kv / 1e9:.2f} GB = {(r['read'] + kv) / 1e9:.1f} GB, {(r['read'] + kv) / n / 1e9:.2f} GB a token, at least {(r['read'] + kv) / H100_BYTES * 1e3:.2f} ms")
    print(f"   while it reads one 2-byte weight, an H100 could do {2 / H100_BYTES * H100_OPS:.0f} operations")
    print(f"   weights and K,V fill {H100_HOLDS / 1e9:.0f} GB at {(H100_HOLDS - r['total']) / (4096 * r['kv']):.1f} conversations")
    c = cost(4096, 32, 32, 32, 14336, 128256, False)
    print(f"   8 conversations, 32 key-value heads: weights {c['total'] / 1e9:.1f}, K,V {8 * 4096 * c['kv'] / 1e9:.1f} GB")
    print("\nRoPE: tokens for one full turn")
    for hd, b in ((128, 5e5), (128, 1e4), (64, 1e4)):
        turns = [2 * math.pi * b ** (2 * j / hd) for j in range(hd // 2)]
        print(f"   {hd} numbers, base {b:g}: fastest {turns[0]:.1f}, slowest {turns[-1]:,.0f}, pairs 16, 32, 48: {turns[hd // 8]:,.0f} {turns[hd // 4]:,.0f} {turns[3 * hd // 8]:,.0f}; {sum(t < 8192 for t in turns)} of {hd // 2} turn fully within 8,192")
    print("   degrees that one token turns pairs 0, 1, 2, 16, 32, 63 of 64, base 500000: " + " ".join(f"{math.degrees(5e5 ** (-j / 64)):.2g}" for j in (0, 1, 2, 16, 32, 63)))


def cases():
    out = []
    for c in list(CONFIGS.values()) + [(4096, 32, 32, 32, 14336, 128256, False), (4096, 32, 64, 8, 14336, 128256, False), (2048, 16, 32, 1, 8192, 128256, True), (64, 5, 8, 4, 172, 512, True), (4096, 32, 32, 8, 14336, 128256, True)]:
        for width in (2, 4):
            out.append(dict(config=c, width=width, **cost(*c, width)))
    print(json.dumps(out, separators=(",", ":")))


if __name__ == "__main__":
    cases() if "--json" in sys.argv else main()
