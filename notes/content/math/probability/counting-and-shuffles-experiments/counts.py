"""Every count on the page that isn't about seeds or sort(). Exact. python3 counts.py > counts.txt"""
from collections import Counter
from fractions import Fraction as Q
from itertools import combinations, permutations, product
from math import comb, e, factorial, log2, perm

from programs import audit, fisher_yates, hand, off_by_one, sample, shuffle


def start(n):
    return list(range(1, n + 1))


def steps(a, sets, choose):
    for i, s in enumerate(sets):
        j = choose(s)
        a[i], a[j] = a[j], a[i]
    return tuple(a)


def follow(picks):
    it = iter(picks)
    return lambda options: next(it)


def in_place(order):
    return sum(x == i for i, x in enumerate(order, 1))


print("== the opening shuffle, three cards, runs of 27")
d = audit(lambda c: shuffle(start(3), c))
print({"".join(map(str, o)): int(p * 27) for o, p in sorted(d.items())})

print("\n== the same for n cards: n, runs / orders, most and fewest runs of one order, runs that change nothing, involutions")
inv = [1, 1]
for n in range(2, 53):
    inv.append(inv[-1] + (n - 1) * inv[-2])
for n in range(2, 8):
    d = audit(lambda c: shuffle(start(n), c))
    runs = {o: p * n**n for o, p in d.items()}
    same = runs[tuple(start(n))]
    assert same == inv[n] and sum(runs.values()) == n**n
    print(n, float(Q(n**n, factorial(n))), max(runs.values()), min(runs.values()), same, inv[n])

print("\n== n^n divided by n - 1 leaves 1:", all(n**n % (n - 1) == 1 for n in range(3, 2000)))
print("51^52 mod 2:", 51**52 % 2)
for n in (4, 5, 6, 7, 10, 18, 52):
    x = Q(inv[n] * factorial(n), n**n)
    print(f"untouched deck of {n}: {float(x):.4g} times its fair share; chance {float(Q(inv[n], n**n)):.3g}")

print("\n== where one card of 52 ends after the opening shuffle, times its fair share")
n = 52
at = [[Q(int(c == p)) for p in range(n)] for c in range(n)]
for i in range(n):
    for row in at:
        here = row[i]
        # The card in place i goes anywhere; a card elsewhere comes to i one time in n.
        row[:] = [(x * (n - 1) + here) / n if p != i else Q(1, n) for p, x in enumerate(row)]
assert all(sum(row) == 1 for row in at)
flat = sorted((float(x * n), c + 1, p + 1) for c, row in enumerate(at) for p, x in enumerate(row))
for x, c, p in (flat[-1], flat[0]):
    print(f"card {c} in place {p}: {x:.4f}")
print("who comes first:", {f"card {c}": round(float(at[c - 1][0] * n), 4) for c in (1, 2, 52)})
small = [[float(sum(q for o, q in audit(lambda c: shuffle(start(4), c)).items() if o[p] == c)) for p in range(4)] for c in range(1, 5)]
print("four cards, by full audit (row card, column place):", small)

print("\n== the settings the text uses, three cards")
for text in ("123 12 12", "123 123 13", "123 23 3"):
    sets = [[int(x) - 1 for x in part] for part in text.split()]
    d = audit(lambda c: steps(start(3), sets, c))
    print(text, {"".join(map(str, o)): str(q) for o, q in sorted(d.items())})

print("one box unticked, 18 runs, orders 123 132 213 231 312 321:")
full = (0, 1, 2)
for k in range(3):
    for gone in full:
        sets = [full] * 3
        sets[k] = tuple(x for x in full if x != gone)
        d = audit(lambda c: steps(start(3), sets, c))
        # Do two neighbouring steps alone give each order one run?
        two = [len({steps(start(3), pair, follow(p)) for p in product(*pair)}) == 6
               for pair in ((sets[0], sets[1], (2,)), ((0,), sets[1], sets[2]))
               if len(pair[0]) * len(pair[1]) * len(pair[2]) == 6]
        print(f"without place {gone + 1} in step {k + 1}:", [int(q * 18) for _, q in sorted(d.items())], "two steps already fair:", any(two))

print("\n== Fisher-Yates: one run each")
for n in range(1, 8):
    d = audit(lambda c: fisher_yates(start(n), c))
    assert len(d) == factorial(n) and set(d.values()) == {Q(1, factorial(n))}
print("n = 1 to 7: every order has chance 1/n!")

print("\n== three cards, any set of positions for each step (7^3 settings)")
subsets = [s for k in (1, 2, 3) for s in combinations((0, 1, 2), k)]

whole = fair = 0
sizes = Counter()
one_box = []
for sets in product(subsets, repeat=3):
    runs = len(sets[0]) * len(sets[1]) * len(sets[2])
    d = audit(lambda c: steps(start(3), sets, c))
    ok = len(d) == 6 and set(d.values()) == {Q(1, 6)}
    assert not ok or runs % 6 == 0
    whole += runs % 6 == 0
    fair += ok
    if ok:
        sizes[runs] += 1
        if sum(map(len, sets)) == 8:
            one_box.append([[x + 1 for x in s] for s in sets])
print(f"{whole} have a multiple of 6 runs, {fair} are fair, by runs {dict(sizes)}")
print("fair with one box unticked:", one_box)

print("\n== the off-by-one: orders reached, chance of each, cards in place")
for n in range(2, 8):
    d = audit(lambda c: off_by_one(start(n), c))
    none = sum(in_place(o) == 0 for o in permutations(start(n)))
    assert set(d.values()) == {Q(1, factorial(n - 1))} and all(in_place(o) == 0 for o in d)
    print(n, "reaches", len(d), "of", factorial(n), "orders;", none, "orders have no card in place")

print("\n== chance that a fair shuffle leaves no card in place")
for n in (2, 3, 4, 5, 6, 7, 10, 52):
    s = sum(Q((-1)**j, factorial(j)) for j in range(n + 1))
    if n < 8:
        assert s * factorial(n) == sum(in_place(o) == 0 for o in permutations(start(n)))
    print(n, s if n < 8 else "", f"{float(s):.10f}", f"off 1/e by {abs(float(s) - 1 / e):.1e}")
print("the opening shuffle leaves no card in place, n = 3 to 7:")
for n in range(3, 8):
    d = audit(lambda c: shuffle(start(n), c))
    q = sum(q for o, q in d.items() if in_place(o) == 0)
    print(n, q, f"{float(q):.4f}")
print("20 fair shuffles in a row without one in place:", f"{e**-20:.1e}")

print("\n== hands of k")
for n in range(1, 8):
    for k in range(n + 1):
        a = audit(lambda c: hand(start(n), k, c))
        b = audit(lambda c: sample(n, k, c))
        assert a == b and len(a) == comb(n, k) and set(a.values()) == {Q(1, comb(n, k))}
print("n to 7, all k: both programs give each subset chance 1/C(n,k)")
print("Floyd, 2 of 3, by the order in which the numbers go in:")


def sample_in_order(n, k, choose):
    chosen = []
    for j in range(n - k + 1, n + 1):
        t = choose(range(1, j + 1))
        chosen.append(j if t in chosen else t)
    return tuple(chosen)


print({o: str(q) for o, q in sorted(audit(lambda c: sample_in_order(3, 2, c)).items())})
print("10 of 100 servers checked, 3 bad, none found:", float(Q(comb(97, 10), comb(100, 10))), Q(90 * 89 * 88, 100 * 99 * 98) == Q(comb(97, 10), comb(100, 10)))
print("five of 52, in order", perm(52, 5), "as sets", comb(52, 5))

print("\n== 4 jobs on 3 machines")
runs = Counter(tuple(c.count(m) for m in range(3)) for c in product(range(3), repeat=4))
print(sum(runs.values()), "runs,", len(runs), "splits", dict(runs), comb(6, 2))
print("== 20 jobs on 3 machines, a machine idle")
n = 20
none_idle = comb(n - 1, 2)
print("splits", comb(n + 2, 2), "with none idle", none_idle, "idle", float(1 - Q(none_idle, comb(n + 2, 2))))
idle = Q(3 * 2**n - 3, 3**n)
brute = Q(sum(factorial(n) // (factorial(a) * factorial(b) * factorial(n - a - b)) for a in range(n + 1) for b in range(n + 1 - a) if 0 in (a, b, n - a - b)), 3**n)
assert idle == brute
print("runs with a machine idle", 3 * 2**n - 3, "of", 3**n)
print("runs, idle", float(idle), "one in", float(1 / idle))

print("\n== seeds")
print("lg 52! =", log2(factorial(52)), " 52! =", f"{factorial(52):.3g}")
for bits in (32, 48, 64, 128, 226, 256):
    print(bits, "bits cover all orders of", max(n for n in range(1, 100) if factorial(n) <= 2**bits), "cards")
print("52! / 2^64 =", f"{factorial(52) / 2**64:.2g}")
print("ms in a day", 86400000, "five cards in order", perm(52, 5), "ratio", 86400000 / perm(52, 5), "2^32 ratio", 2**32 / perm(52, 5), "no wrong seed fits", (1 - 1 / perm(52, 5)) ** 86400000, "200,000 ratio", 200000 / perm(52, 5))
