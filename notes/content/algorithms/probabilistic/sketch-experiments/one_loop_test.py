"""Checks what the note says about one_loop.py: python3 one_loop_test.py (15 s)"""
import operator, random, statistics
from collections import Counter
from elements import NAMES, registers
from one_loop import count, distinct, rank, sketch

random.seed(1)
one = lambda v: 1
S = [f"p{int(random.paretovariate(.6)) % 50000}" for _ in range(200_000)]
true = Counter(S)

# max: repeats and order leave no trace, and overlapping parts merge exactly
H = sketch(S, 1, 256, rank, max)
assert H == sketch(S + S, 1, 256, rank, max) == sketch(set(S), 1, 256, rank, max)
A, B = S[:120_000], S[80_000:]
both = lambda f, P, Q: [[f(a, b) for a, b in zip(p, q)] for p, q in zip(P, Q)]
assert both(max, sketch(A, 1, 256, rank, max), sketch(B, 1, 256, rank, max)) == H
print(f"distinct {len(true):,}, estimate {distinct(H):,.0f} (standard error 6.5%)")

# +: never too low; repeats double it; overlap is counted twice; subtraction undoes it
P = sketch(S, 4, 1024, one, operator.add)
assert all(count(P, x) >= n for x, n in true.items())
assert sketch(S + S, 4, 1024, one, operator.add) == both(operator.add, P, P)
PA, PB = (sketch(X, 4, 1024, one, operator.add) for X in (A, B))
top = true.most_common(1)[0][0]
print(f"{top}: true {true[top]:,}, whole {count(P, top):,}, overlapping parts {count(both(operator.add, PA, PB), top):,}")
assert both(operator.sub, P, sketch(S[120_000:], 4, 1024, one, operator.add)) == PA

# or: the same loop is a Bloom filter
F = sketch(S, 4, 1 << 17, one, operator.or_)
assert all(count(F, x) for x in true)

# rank: about half are 1, a quarter 2, ...
c = Counter(rank(random.getrandbits(64)) for _ in range(100_000))
assert abs(c[1] - 50_000) < 800 and abs(c[2] - 25_000) < 700

# distinct() is right on average; 0.7213 is the constant for many cells, 0.4% high at 256
e = [distinct(sketch((f"{t}-{i}" for i in range(3526)), 1, 256, rank, max)) / 3526 - 1 for t in range(300)]
print(f"300 streams, 256 cells: mean error {statistics.mean(e):+.1%}, spread {statistics.stdev(e):.1%}")
assert abs(statistics.mean(e) - 0.004) < 0.012 and abs(statistics.stdev(e) - 0.065) < 0.009

# the 16 registers of the first figure: the mean guess, times 16, times the constant for 16
R = registers(NAMES)
guesses = [2.0 ** c for c in R]
assert sum(guesses) == 512 and round(statistics.harmonic_mean(guesses), 1) == 9.9
assert round(distinct([R], 1)) == 159 and round(distinct([R], 0.673)) == 107

# min: from 0 the cells never move
assert not any(map(any, sketch(S, 1, 256, lambda v: v, min)))
print("ok")
