"""Every number in the note. Run: python3 checks.py > checks.txt"""
from itertools import combinations, product
from math import comb, log10
import random

from reed_solomon import BYTES, decode, encode, exp, fast, modulo, multiply, through, value

rng = random.Random(544)

print("== Zeros of polynomials")
print("x^2 - 1 modulo 8 is zero at", [x for x in range(8) if (x * x - 1) % 8 == 0], "| modulo 7 at", [x for x in range(7) if (x * x - 1) % 7 == 0])
print("128 x modulo 256 is zero at", sum(128 * x % 256 == 0 for x in range(256)), "of 256 values of x")
print("bytes with an inverse modulo 256:", sum(any(a * b % 256 == 1 for b in range(256)) for a in range(256)))

print("\n== The (6, 2) code modulo 7")
seven = modulo(7)
sent = encode(seven, [3, 5], 6)
print("data 3 5, codeword", sent, "| 3 + 2x:", [(3 + 2 * x) % 7 for x in range(6)])
code = [encode(seven, list(d), 6) for d in product(range(7), repeat=2)]
apart = [sum(a != b for a, b in zip(u, v)) for u, v in combinations(code, 2)]
print(len(code), "codewords, least distance", min(apart))
erased = sum(1 for c in combinations(range(6), 4) if decode(seven, [None if i in c else v for i, v in enumerate(sent)], 2) == sent)
print("four erasures: recovered in", erased, "of", comb(6, 4), "patterns")
good = total = 0
for places in combinations(range(6), 2):
    for shift in product(range(1, 7), repeat=2):
        word = sent[:]
        for i, s in zip(places, shift):
            word[i] = (word[i] + s) % 7
        total += 1
        good += decode(seven, word, 2) == sent
print("two errors: corrected in", good, "of", total)
wrong = tied = silent = total = 0
for places in combinations(range(6), 3):
    for shift in product(range(1, 7), repeat=3):
        word = sent[:]
        for i, s in zip(places, shift):
            word[i] = (word[i] + s) % 7
        total += 1
        best = min(sum(a != b for a, b in zip(word, c)) for c in code)
        wrong += best < 3
print(f"three errors: another codeword is nearer in {wrong} of {total}, or {wrong / total:.0%}")

print("\n== The same code with bytes")
for n, k in ((14, 10), (9, 6), (20, 10)):
    ok = 0
    for _ in range(300):
        data = [rng.randrange(256) for _ in range(k)]
        c = encode(BYTES, data, n)
        t = rng.randint(0, (n - k) // 2)
        e = n - k - 2 * t
        hit = rng.sample(range(n), t + e)
        word = c[:]
        for i in hit[:t]:
            word[i] ^= rng.randrange(1, 256)
        for i in hit[t:]:
            word[i] = None
        ok += decode(BYTES, word, k) == c
    print(f"({n}, {k}): t errors and n - k - 2t erasures at random places, recovered {ok} of 300")
data = [rng.randrange(256) for _ in range(10)]
c = encode(BYTES, data, 14)
ok = sum(all(through(BYTES, [(i, c[i]) for i in keep], x) == c[x] for x in range(14)) for keep in combinations(range(14), 10))
print("(14, 10): recovered from", ok, "of the", comb(14, 10), "choices of 10 blocks")

print("\n== Polynomials of degree 8 over {0, 1}")


def times(a, b):
    r = 0
    while b:
        r ^= a if b & 1 else 0
        a, b = a << 1, b >> 1
    return r


reducible = {times(a, b) for a in range(2, 256) for b in range(2, 256)}
irreducible = [m for m in range(256, 512) if m not in reducible]


def order(g, m):
    p, n = g, 1
    while p != 1:
        p, n = multiply(p, g, m), n + 1
    return n


primitive = [m for m in irreducible if order(2, m) == 255]
print(len(irreducible), "irreducible, the first five", [hex(m) for m in irreducible[:5]])
print(len(primitive), "of them primitive, the first five", [hex(m) for m in primitive[:5]])
print("order of 2 modulo 0x11b:", order(2, 0x11b), "| of 3:", order(3, 0x11b), "| of 2 modulo 0x11d:", order(2, 0x11d))
print("0x100 = 2^8 factors, so modulo it 2 times 0x80 is", multiply(2, 0x80, 0x100))
print("2 times 0x80: modulo 0x11d", hex(multiply(2, 0x80)), "| modulo 0x11b", hex(multiply(2, 0x80, 0x11b)))
print("0x53 times 0xca: modulo 0x11d", hex(multiply(0x53, 0xca)), "| modulo 0x11b", hex(multiply(0x53, 0xca, 0x11b)))
print("7 times 0x9a: carryless", bin(times(7, 0x9a)), "modulo 0x11d", hex(multiply(7, 0x9a)))
print("table product equals the loop for all pairs:", all(fast(a, b) == multiply(a, b) for a in range(256) for b in range(256)))
print("exp[0..9]:", [hex(v) for v in exp[:10]])

print("\n== Storage")
for n, k in ((14, 10), (9, 6), (16, 12)):
    print(f"{k} + {n - k}: {n / k:.2f} times the data, any {n - k} losses, a repair reads {k}")
print("repair of one 256 MB block of 10 + 4 reads", 10 * 256 / 1000, "GB")

print("\n== RS(544, 514) with 10-bit symbols")
print("codeword of", 5440, "bits, check symbols", 30, f"or {30 / 514:.1%} more")
print("longest burst that touches at most 15 symbols:", max(b for b in range(1, 200) if max((s + b - 1) // 10 + 1 for s in range(10)) <= 15), "bits")


def fails(p, n=544, t=15, m=10):
    s = 1 - (1 - p) ** m
    return sum(comb(n, i) * s ** i * (1 - s) ** (n - i) for i in range(t + 1, 80)), n * s


for p in (1e-3, 3.8e-4, 2.4e-4, 1e-4, 1e-5):
    f, mean = fails(p)
    print(f"bit error rate {p:.1e}, independent: {mean:.2f} wrong symbols per codeword on average, more than 15 with probability {f:.1e}")
print(f"choices of 514 symbols out of 544: about 10^{log10(comb(544, 30)):.0f}")

print("\n== Divisibility form, over 8 elements: 7 symbols, 4 of them check symbols")
from reed_solomon import Field

E8 = [1, 2, 4, 3, 6, 7, 5]
L8 = {v: i for i, v in enumerate(E8)}
eight = Field(8, lambda a, b: a ^ b, lambda a, b: a ^ b, lambda a, b: E8[(L8[a] + L8[b]) % 7] if a and b else 0, lambda a: E8[-L8[a] % 7])
for n in (7, 6):
    least = n
    count = 0
    for w in product(range(8), repeat=n):
        if any(w) and all(value(eight, w, E8[i]) == 0 for i in range(4)):
            count += 1
            least = min(least, sum(v != 0 for v in w))
    print(f"length {n}: {count + 1} polynomials with zeros at 1, 2, 4, 3, least number of nonzero symbols {least} (n - k + 1 = 5)")

print("\n== Polynomial hash modulo 101: messages of 4 symbols, all evaluation points")
worst = 0
for _ in range(20000):
    a, b = [[rng.randrange(101) for _ in range(4)] for _ in range(2)]
    if a != b:
        worst = max(worst, sum((sum((x - y) * pow(r, i + 1, 101) for i, (x, y) in enumerate(zip(a, b)))) % 101 == 0 for r in range(101)))
print("most points at which two of 20,000 random pairs agree:", worst, "| bound: 4 of 101")
