"""The small calculations of the note, in the formats' own rounding. Run: python3 numbers.py > numbers.txt"""
import struct


def bf16(x):
    u = struct.unpack("<I", struct.pack("<f", x))[0]
    u = (u + 0x7FFF + ((u >> 16) & 1)) & 0xFFFF0000
    return struct.unpack("<f", struct.pack("<I", u))[0]


def fp16(x):
    return struct.unpack("<e", struct.pack("<e", x))[0]


print("# weights just above this lose the update; half a gap is 2^(e-p) between 2^e and 2^(e+1)")
for update in (8e-5, 8e-7):
    for name, p in (("BF16", 8), ("FP16", 11), ("FP32", 24)):
        e = -60
        while 2.0 ** (e - p) <= update:
            e += 1
        print(f"{name}, update {update}: 2^{e} = {2.0**e:g}")

print("# 0.05 plus 8e-5, a thousand times, and counting by ones")
for name, q in (("BF16", bf16), ("FP16", fp16)):
    w, n = q(0.05), 0.0
    for _ in range(1000):
        w = q(w + 8e-5)
    while q(n + 1) != n:
        n = q(n + 1)
    print(f"{name}: {q(0.05)} -> {w}, counts to {n:g}")

print("# Adam in FP16")
print("epsilon 1e-8 ->", fp16(1e-8), " 1.7e-4 squared ->", fp16(1.7e-4**2), " 1.8e-4 squared ->", fp16(1.8e-4**2))

print("# gradients of the recorded step that become 0 at the largest loss scale without overflow")
lines = [line for line in open("results.txt") if line.startswith("sizes")][:2]
counts = [sum(pair) for pair in zip(*(map(int, line.split(":")[1].split()) for line in lines))]
sizes = {i - 63: n for i, n in enumerate(counts) if n}  # n gradients from 2^e up to 2^(e+1)
for name, halfway, limit in (("FP16", -25, 16), ("FP8 E4M3", -10, 9)):
    k = limit - 1 - max(sizes)
    lost = sum(n for e, n in sizes.items() if e + k < halfway)
    print(f"{name}: scale 2^{k}, {100 * lost / sum(counts):.1f}% become 0")
