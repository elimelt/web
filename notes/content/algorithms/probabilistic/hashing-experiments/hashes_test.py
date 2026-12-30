"""Checks hashes.c against Python's big integers, the claims about low bits,
and a collision in MurmurHash64A. python3 hashes_test.py"""
import ctypes as C, os, random, subprocess, tempfile

here = os.path.dirname(os.path.abspath(__file__))
with tempfile.TemporaryDirectory() as d:
    so = os.path.join(d, "h.so")
    shim = os.path.join(d, "shim.c")  # ctypes has no 128-bit integers
    open(shim, "w").write(f'''#include "{here}/hashes.c"
uint64_t ma(uint64_t x, uint64_t a1, uint64_t a0, uint64_t b1, uint64_t b0) {{
  return multiply_add(x, (u128)a1 << 64 | a0, (u128)b1 << 64 | b0); }}''')
    subprocess.run(["gcc", "-O2", "-Wall", "-Wno-parentheses", "-shared", "-fPIC", "-o", so, shim], check=True)
    lib = C.CDLL(so)
u64 = C.c_uint64
for f in ("multiply", "mix", "tabulate", "cubic", "ma"):
    getattr(lib, f).restype = u64
W, P, r = 1 << 64, (1 << 61) - 1, random.Random(1)
w = lambda: r.getrandbits(64)
T = [[w() for _ in range(256)] for _ in range(8)]
CT = ((u64 * 256) * 8)(*[(u64 * 256)(*row) for row in T])


def fmix(x):  # as in MurmurHash3.cpp, step by step
    x ^= x >> 33; x = x * 0xFF51AFD7ED558CCD % W
    x ^= x >> 33; x = x * 0xC4CEB9FE1A85EC53 % W
    return x ^ x >> 33


keys = [0, 1, P - 1, P, P + 1, W - 1] + [w() for _ in range(20000)]
for x in keys:
    a, s = w() | 1, w()
    assert lib.multiply(u64(x), u64(a)) == a * x % W
    assert lib.mix(u64(x), u64(s)) == fmix(x ^ s)
    A, B = r.getrandbits(128), r.getrandbits(128)
    assert lib.ma(u64(x), u64(A >> 64), u64(A % W), u64(B >> 64), u64(B % W)) == ((A * x + B) % (W * W)) >> 64
    t = 0
    for i in range(8):
        t ^= T[i][x >> 8 * i & 255]
    assert lib.tabulate(u64(x), CT) == t
    c = [r.choice([0, P - 1, r.randrange(P)]) for _ in range(4)]
    assert lib.cubic(u64(x), (u64 * 4)(*c)) == ((c[0] * x**3 + c[1] * x**2 + c[2] * x + c[3]) % P) << 3
    # low bits: only the last 10 bits of the key count, whatever a is
    y = x & 1023 | w() & ~1023
    assert (lib.multiply(u64(x), u64(a)) ^ lib.multiply(u64(y), u64(a))) & 1023 == 0


# MurmurHash64A on keys of 16 bytes: two that collide under every seed. The
# blocks are scrambled before the seed meets them, so differences in the top bit
# can be planted there, and the second cancels the first.
M64 = 0xC6A4A7935BD1E995


def murmur64a(key, seed):
    h = (seed ^ len(key) * M64) % W
    for j in range(0, len(key), 8):
        k = int.from_bytes(key[j : j + 8], "little") * M64 % W
        h = (h ^ (k ^ k >> 47) * M64) * M64 % W
    h = (h ^ h >> 47) * M64 % W
    return h ^ h >> 47


def unscramble(k):
    inv = pow(M64, -1, W)
    k = k * inv % W
    return ((k ^ k >> 47) * inv % W).to_bytes(8, "little")


one = unscramble(1) + unscramble(2)
two = unscramble(1 | 1 << 63) + unscramble(2 | 1 << 63)
assert one != two and all(murmur64a(one, s) == murmur64a(two, s) for s in [0xADC83B19] + [w() for _ in range(10000)])
print("MurmurHash64A:", one.hex(), "and", two.hex(), "collide under every seed tried")
print(len(keys), "keys: all five functions agree with big-integer arithmetic")
