"""Checks sample.py and the counts the note gives for it.

  python3 test_sample.py        (about half a minute, prints what it found)
"""
import random
from collections import Counter
from math import comb, inf

import sample as s

random.seed(7)

# The printed heap keeps the k lowest tickets, and t is the next one.
for n in (5, 101, 3000):
    tickets = {i: random.random() for i in range(n)}
    t, kept = s.sample([(i, 1) for i in range(n)], 100, lambda r, w: tickets[r])
    order = sorted(tickets, key=tickets.get)
    assert {r for _, _, r in kept} == set(order[:100])
    assert t == (tickets[order[100]] if n > 100 else inf)

# Every pair out of six is equally likely, and stays so at every length.
for n in (3, 6):
    pairs = Counter()
    for _ in range(60_000):
        pairs[tuple(sorted(r for _, _, r in s.sample([(i, 1) for i in range(n)], 2, s.plain)[1]))] += 1
    assert len(pairs) == comb(n, 2)
    assert all(abs(c / 60_000 * comb(n, 2) - 1) < 0.07 for c in pairs.values()), pairs

# Estimates average to the truth, for the total and for any single record.
weights = [1, 1, 1, 1, 2, 3, 5, 8, 40, 100]
sums = {"weighted": [0.0] * 10, "plain": [0.0] * 10}
N = 200_000
for _ in range(N):
    stream = list(enumerate(weights))
    t, kept = s.sample(stream, 4, s.weighted)
    for _, w, r in kept:
        sums["weighted"][r] += max(w, 1 / t) / N
    t, kept = s.sample(stream, 4, s.plain)
    for _, w, r in kept:
        sums["plain"][r] += w / t / N
for name, got in sums.items():
    print(name, "average estimate per record", [round(x, 2) for x in got])
    assert all(abs(g / w - 1) < 0.03 for g, w in zip(got, weights))
t, kept = s.sample(list(enumerate(weights)), 20, s.weighted)
assert s.total(t, kept, lambda r: True) == sum(weights)

# Two halves, sampled apart and pooled, give the sample of the whole.
w = [int(random.paretovariate(1.1)) for _ in range(20_000)]
tick = [(1 - random.random()) / v for v in w]
low = lambda ids: sorted(ids, key=tick.__getitem__)[:101]
assert low(low(range(9000)) + low(range(9000, 20_000))) == low(range(20_000))

# Algorithm R, and the slip of drawing from one number too few.
def slip(n, k):
    kept = list(range(k))
    for seen in range(k + 1, n + 1):
        j = random.randrange(seen - 1)
        if j < k:
            kept[j] = seen - 1
    return kept

for k in (1, 2, 5):
    right, wrong = Counter(), Counter()
    for _ in range(100_000):
        right.update(s.reservoir(range(10), k))
        wrong.update(slip(10, k))
    print(f"k={k} of 10, Algorithm R", [round(right[i] / 1e5, 3) for i in range(10)])
    print(f"k={k} of 10, with the slip", [round(wrong[i] / 1e5, 3) for i in range(10)])
    for i in range(10):
        assert abs(right[i] / 1e5 - k / 10) < 0.01
        assert abs(wrong[i] / 1e5 - ((k - 1) / 9 if i < k else k / 9)) < 0.01

# Two reservoirs pooled by their counts: every pair out of 3 + 7 is equally likely.
def pool(samples, counts, k):
    samples, counts, out = [list(x) for x in samples], list(counts), []
    for _ in range(k):
        m = random.choices(range(len(counts)), counts)[0]
        out.append(samples[m].pop(random.randrange(len(samples[m]))))
        counts[m] -= 1
    return out

pairs = Counter()
for _ in range(180_000):
    parts = s.reservoir(range(3), 2), s.reservoir(range(3, 10), 2)
    pairs[tuple(sorted(pool(parts, (3, 7), 2)))] += 1
assert len(pairs) == comb(10, 2)
assert all(abs(c / 180_000 * comb(10, 2) - 1) < 0.07 for c in pairs.values()), pairs
print("two reservoirs pooled: 45 pairs, each between", *(round(f(pairs.values()) / 4000, 3) for f in (min, max)), "of its fair share")

# One percent of 100,000 events by 2,000 users, chosen by chance and by user.
r = random.Random(5)
[r.paretovariate(1.1) for _ in range(20_000)], [r.random() for _ in range(20_000)]
events = [str(r.randrange(2000)) for _ in range(100_000)]
made = Counter(events)
print(f"{len(events)} events of {len(made)} users, {len(events) / len(made):.2f} each")
for name, ticket in (("random()", lambda e: r.random()), ("unit_hash(user)", s.unit_hash)):
    kept = Counter(e for e in events if ticket(e) < 0.01)
    whole = sum(kept[u] == made[u] for u in kept)
    print(f"{name} < 0.01 keeps {sum(kept.values())} events of {len(kept)} users, {whole} of them whole, {sum(kept.values()) / len(kept):.2f} each")
