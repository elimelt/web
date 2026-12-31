"""Checks the numbers in the note, with Python's integers beside mixers.c.
python3 facts.py > facts.txt"""
import ctypes as C, math, os, random, subprocess, tempfile

here = os.path.dirname(os.path.abspath(__file__))
with tempfile.TemporaryDirectory() as d:
    so = os.path.join(d, "mixers.so")
    subprocess.run(["gcc", "-O2", "-shared", "-fPIC", "-w", "-o", so, os.path.join(here, "mixers.c")], check=True)
    lib = C.CDLL(so)
u64, W, r = C.c_uint64, 1 << 64, random.Random(1)
for f in ("splitmix64", "fmix64", "xorshift64star", "lcg", "unfmix64", "unshift", "inverse"):
    getattr(lib, f).restype = u64
lib.fmix32.restype = C.c_uint32
one = lambda f, x: f(u64(x))


def draw(f, state, n=1):
    s = u64(state)
    return [f(C.byref(s)) for _ in range(n)], s.value


GAMMA = 0x9E3779B97F4A7C15


def splitmix(z):  # the output function, without the addition
    z = (z ^ z >> 30) * 0xBF58476D1CE4E5B9 % W
    z = (z ^ z >> 27) * 0x94D049BB133111EB % W
    return z ^ z >> 31


def fmix(z):
    z = (z ^ z >> 33) * 0xFF51AFD7ED558CCD % W
    z = (z ^ z >> 33) * 0xC4CEB9FE1A85EC53 % W
    return z ^ z >> 33


def back(y, s):
    x = y
    while s < 64:
        x ^= x >> s
        s *= 2
    return x


def unsplitmix(z):
    z = back(z, 31) * pow(0x94D049BB133111EB, -1, W) % W
    z = back(z, 27) * pow(0xBF58476D1CE4E5B9, -1, W) % W
    return back(z, 30)


for _ in range(20000):
    x = r.getrandbits(64)
    assert one(lib.fmix64, x) == fmix(x) and one(lib.unfmix64, fmix(x)) == x
    assert draw(lib.splitmix64, x)[0][0] == splitmix((x + GAMMA) % W)
    assert unsplitmix(splitmix(x)) == x
    s = r.randrange(1, 64)
    assert lib.unshift(u64(x ^ x >> s), C.c_int(s)) == x
    assert one(lib.inverse, x | 1) == pow(x | 1, -1, W)
print("fmix64 and SplitMix64: C and Python agree, and the inverses give the input back")
print("fmix64(0) =", one(lib.fmix64, 0), " fmix32(0) =", lib.fmix32(0), " fmix64(1) =", hex(one(lib.fmix64, 1)))
print("SplitMix64 from seed 0:", *map(hex, draw(lib.splitmix64, 0, 3)[0]))
print("inverse of 0xff51afd7ed558ccd:", hex(pow(0xFF51AFD7ED558CCD, -1, W)))

# One output gives the state, and with it every later output.
out, _ = draw(lib.splitmix64, 20261231, 5)
state = unsplitmix(out[0])
assert draw(lib.splitmix64, state, 4)[0] == out[1:]
print("one output of SplitMix64 predicts the next ones: yes")

# Seeds a and b are the same cycle, b - a times the inverse of GAMMA steps apart.
inv = pow(GAMMA, -1, W)
gap = lambda d: min(d * inv % W, -d * inv % W)
print(f"seeds 1 and 2 are {gap(1):.3g} steps apart; the closest two seeds below 1,000 are {min(map(gap, range(1, 1000))):.3g}")
assert (1 + gap(1) * GAMMA) % W == 2 or (2 + gap(1) * GAMMA) % W == 1

# The same 1,024 row numbers under every seed below 1,024.
sets = {frozenset(fmix(x ^ s) for x in range(1024)) for s in range(1024)}
print("sets of hashes of 0 to 1,023 under the 1,024 smallest XORed seeds:", len(sets))

# A difference in the top bit passes through XOR, addition and an odd product.
for _ in range(20000):
    x, k, m = r.getrandbits(64), r.getrandbits(64), r.getrandbits(64) | 1
    assert (x ^ k ^ 1 << 63) * m % W == ((x ^ k) * m % W) ^ 1 << 63

# Linear congruential generator: bit k repeats after 2^(k+1) steps.
seq, _ = draw(lib.lcg, 1, 1 << 14)
for k in range(12):
    bits = [x >> k & 1 for x in seq]
    p = next(p for p in (1 << i for i in range(14)) if bits[p:] == bits[:-p])
    assert p == 2 << k
print("lcg: bit 0 has period 2, bit 1 period 4, ..., bit 11 period 4096; low bits from state 1:", [x & 1 for x in seq[:8]])

# The step of xorshift64* is linear over XOR, and its zero state is stuck.
nxt = lambda s: draw(lib.xorshift64star, s)[1]
assert nxt(0) == 0
for _ in range(2000):
    a, b = r.getrandbits(64), r.getrandbits(64)
    assert nxt(a ^ b) == nxt(a) ^ nxt(b)
print("xorshift64*: next(a ^ b) == next(a) ^ next(b), next(0) == 0")

# The step as a 64 x 64 matrix of bits, a list of images of 1, 2, 4, ...
# Its order is 2^64 - 1 exactly when T^(2^64 - 1) = 1 and no prime can be left out.
def times(a, b):  # a after b
    def image(v):
        y = 0
        for i in range(64):
            if v >> i & 1:
                y ^= a[i]
        return y
    return [image(v) for v in b]


def power(t, n):
    y = [1 << i for i in range(64)]
    while n:
        if n & 1:
            y = times(t, y)
        t, n = times(t, t), n >> 1
    return y


T, unit, full = [nxt(1 << i) for i in range(64)], [1 << i for i in range(64)], W - 1
primes = (3, 5, 17, 257, 641, 65537, 6700417)
assert math.prod(primes) == full and power(T, full) == unit
assert all(power(T, full // p) != unit for p in primes)
print("xorshift64*: every nonzero state lies on one cycle of 2^64 - 1")
few = draw(lib.xorshift64star, 1, 8)[0]
print("xorshift64* from state 1:", *(f"{x:016x}" for x in few[:4]))

n = 1 << 32
print(f"chance of a repeat among 2^32 random 64-bit values: {1 - math.exp(-n * (n - 1) / 2 / W):.3f}")
