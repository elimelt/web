# Independent reference for the HllSets figure: a Python HyperLogLog with the
# same hash bits (the recorded high 32 bits of MurmurHash64A, remixed by
# MurmurHash3's finalizer for seeds other than 0) and Ertl's estimator,
# written from Ertl (2017), Algorithm 6, with q = 32 - p.
#   python3 hll-sets.gen.py > hll-sets.fixture.json
import base64, json, math, struct

KEYS = "../../../../content/algorithms/probabilistic/sketch-experiments/hll_sets_keys.json"
data = json.load(open(KEYS))
raw = base64.b64decode(data["hi32"])
hashes = list(struct.unpack("<%dI" % (len(raw) // 4), raw))
M32 = 0xFFFFFFFF

def rehash(h, seed):
    if seed == 0:
        return h
    x = h ^ ((seed * 0x9E3779B9) & M32)
    x ^= x >> 16; x = (x * 0x85EBCA6B) & M32
    x ^= x >> 13; x = (x * 0xC2B2AE35) & M32
    x ^= x >> 16
    return x

def sketch(p, ranges, seed):
    q = 32 - p
    regs = [0] * (1 << p)
    for lo, hi in ranges:
        for i in range(lo, hi):
            x = rehash(hashes[i], seed)
            j = x >> q
            w = (x << p) & M32
            rho = q + 1 if w == 0 else (32 - w.bit_length()) + 1
            regs[j] = max(regs[j], rho)
    return regs

def sigma(x):
    if x == 1.0:
        return math.inf
    y, z = 1.0, x
    while True:
        x *= x; zp = z; z += x * y; y += y
        if zp == z:
            return z

def tau(x):
    if x == 0.0 or x == 1.0:
        return 0.0
    y, z = 1.0, 1.0 - x
    while True:
        x = math.sqrt(x); zp = z; y *= 0.5; z -= (1 - x) ** 2 * y
        if zp == z:
            return z / 3

def ertl(regs, p):
    m, q = len(regs), 32 - p
    C = [0] * (q + 2)
    for v in regs:
        C[v] += 1
    z = m * tau(1 - C[q + 1] / m)
    for k in range(q, 0, -1):
        z = 0.5 * (z + C[k])
    z += m * sigma(C[0] / m)
    return m * m / (2 * math.log(2)) / z

cases = []
for p, a, b, seed in [(8, (0, 12000), (8000, 20000), 0), (10, (0, 12000), (8000, 20000), 0), (12, (0, 3000), (2500, 20000), 3),
                      (14, (100, 900), (500, 20000), 7), (14, (0, 20000), (19000, 20000), 0), (10, (0, 5000), (6000, 9000), 11)]:
    sa, sb = sketch(p, [a], seed), sketch(p, [b], seed)
    union = [(min(a[0], b[0]), max(a[1], b[1]))] if max(a[0], b[0]) <= min(a[1], b[1]) else [a, b]
    su = sketch(p, union, seed)
    cases.append({"p": p, "a": a, "b": b, "seed": seed, "ea": ertl(sa, p), "eb": ertl(sb, p), "eu": ertl(su, p),
                  "regsum": [sum(sa), sum(sb), sum(su)]})
print(json.dumps({"n": len(hashes), "first": hashes[:3], "cases": cases}))
