"""Every number in the note on martingales, exactly unless it says "simulated".

    python3 check.py > check.txt

The model: each sale comes from version A (+1) or version B (-1), so the lead
after n sales is a walk with steps +1 and -1. "share" is the chance of A.
"""

import json
import os
from fractions import Fraction as F
from itertools import product
from math import ceil, comb, exp, lgamma, log, pi, sqrt

import numpy as np
from scipy.stats import binom, norm

from wealth import watch

HERE = os.path.dirname(os.path.abspath(__file__))
Z = norm.ppf(0.975)


def title(s):
    print(f"\n== {s}")


# ---------------------------------------------------------------- 1. peeking

def peeking(total, every, first=None, share=0.5):
    """Chance that |lead| >= Z sqrt(n) at some look, and the same per look.

    Steps from look to look by convolution with a binomial; what has crossed
    is taken out. Exact up to rounding."""
    first = first or every
    alive = np.array([1.0])        # over a = number of A sales, starting at lo
    lo, n, out, by = 0, 0, 0.0, []
    kernels = {}
    look = first
    while look <= total:
        step = look - n
        if step not in kernels:
            kernels[step] = binom.pmf(np.arange(step + 1), step, share)
        alive = np.convolve(alive, kernels[step])
        n = look
        a = lo + np.arange(len(alive))
        inside = np.abs(2 * a - n) < Z * sqrt(n)
        out += alive[~inside].sum()
        by.append((n, out))
        keep = np.flatnonzero(inside)
        lo += keep[0]
        alive = alive[keep[0]:keep[-1] + 1]
        look += every
    return out, by


title("1. chance that a difference between identical versions is ever 'significant' (p < 0.05, two-sided, normal)")
peek = {}
for every, first in ((10000, None), (1000, None), (500, None), (100, None), (10, 100), (1, 100)):
    p, _ = peeking(10000, every, first)
    peek[every] = p
    looks = (10000 - (first or every)) // every + 1
    print(f"10,000 sales, look every {every:>6}, first at {first or every:>6}: {looks:>5} looks  {p:.4f}")


def peeking_at(bar, every, total):
    """The same with any bar in place of Z."""
    global Z
    old, Z = Z, bar
    p, _ = peeking(total, every)
    Z = old
    return p


for bar in (2.55, 2.56, 2.57):
    print(f"ten looks, every 1,000, at a bar of {bar}: {peeking_at(bar, 1000, 10000):.4f}")
_, by = peeking(10**6, 100)
by = dict(by)
for n in (100, 200, 500, 1000, 2000, 5000, 10000, 100000, 1000000):
    print(f"look every 100, up to {n:>8}: {by[n]:.4f}")

# ---------------------------------------------------------------- 2. doubling

title("2. doubling the stake until the first win, forced to stop after n rounds")
for n in (1, 5, 10, 20):
    win, lose = 1 - F(1, 2**n), F(1, 2**n)
    print(f"n={n:>2}: +1 with chance {float(win):.7f}, -{2**n-1:,} with chance {float(lose):.2e}, mean {win - lose*(2**n-1)}")

# ---------------------------------------------------------------- 3. first to a lead

def solve(rows, rhs):
    """Gauss elimination in fractions."""
    n = len(rows)
    m = [list(r) + [b] for r, b in zip(rows, rhs)]
    for i in range(n):
        j = next(k for k in range(i, n) if m[k][i] != 0)
        m[i], m[j] = m[j], m[i]
        d = m[i][i]
        m[i] = [v / d for v in m[i]]
        for k in range(n):
            if k != i and m[k][i] != 0:
                f = m[k][i]
                m[k] = [x - f * y for x, y in zip(m[k], m[i])]
    return [r[-1] for r in m]


def first_to(a, b, p):
    """Walk from 0 to +a or -b: chance of +a and mean time, by linear equations."""
    p = F(p)
    states = list(range(-b + 1, a))
    ix = {s: i for i, s in enumerate(states)}
    rows, r1, r2 = [], [], []
    for s in states:
        row = [F(0)] * len(states)
        row[ix[s]] = F(1)
        hit = F(0)
        for t, q in ((s + 1, p), (s - 1, 1 - p)):
            if t == a:
                hit += q
            elif t in ix:
                row[ix[t]] -= q
        rows.append(row)
        r1.append(hit)
        r2.append(F(1))
    return solve(rows, r1)[ix[0]], solve(rows, r2)[ix[0]]


title("3. first to a lead of a, or -b")
for a, b in ((1, 1), (3, 5), (10, 10), (10, 30), (2, 9)):
    hit, time = first_to(a, b, F(1, 2))
    assert hit == F(b, a + b) and time == a * b
    print(f"fair a={a} b={b}: {hit} = b/(a+b), mean time {time} = ab")
for p in (F(11, 20), F(3, 5), F(21, 40)):
    r = (1 - p) / p
    for a, b in ((10, 10), (3, 5), (7, 2)):
        hit, time = first_to(a, b, p)
        want = (1 - r**b) / (1 - r ** (a + b))
        assert hit == want
        assert time == (a * hit - b * (1 - hit)) / (2 * p - 1)
        if a == b:
            assert hit == 1 / (1 + r**a)
            print(f"share {float(p)} lead {a}: right {float(hit):.4f}, mean time {float(time):.1f}")
for p in (0.55, 0.525, 0.6):
    for h in (15, 30, 60):
        hit = 1 / (1 + ((1 - p) / p) ** h)
        print(f"share {p} lead {h}: right {hit:.4f} mean time {(2*hit-1)*h/(2*p-1):.0f}, if identical {h*h}")

title("3b. stopping when A is ahead by one: chance by n sales, and the lead otherwise")
for n in (1, 9, 99, 999, 9999):
    # reflection: not ahead by n (odd) has the chance of S_n = -1; brute force below agrees
    miss = binom.pmf((n - 1) // 2, n, 0.5)
    print(f"n={n}: ahead at some point {1-miss:.4f}, otherwise behind by {(1-miss)/miss:.1f} on average")
for n in (1, 3, 5, 9, 11):  # brute force
    miss = tot = 0
    for path in product((1, -1), repeat=n):
        s = 0
        for x in path:
            s += x
            if s == 1:
                break
        else:
            miss += 1
            tot += s
    m = binom.pmf((n - 1) // 2, n, 0.5)
    assert abs(miss / 2**n - m) < 1e-12 and abs(tot / miss + (1 - m) / m) < 1e-9

# ---------------------------------------------------------------- 4. patterns

def ends(word):
    """Lengths k for which the first k letters are also the last k."""
    return [k for k in range(1, len(word) + 1) if word[:k] == word[-k:]]


def by_rule(word, chance):
    tot = F(0)
    for k in ends(word):
        p = F(1)
        for c in word[:k]:
            p *= chance[c]
        tot += 1 / p
    return tot


def by_equations(word, chance):
    """Mean wait from the automaton that tracks how much of the word is matched."""
    n = len(word)
    rows, rhs = [], []
    for s in range(n):
        row = [F(0)] * n
        row[s] += 1
        for c, p in chance.items():
            t = word[:s] + c
            k = next(k for k in range(min(n, len(t)), -1, -1) if t.endswith(word[:k]))
            if k < n:
                row[k] -= p
        rows.append(row)
        rhs.append(F(1))
    return solve(rows, rhs)[0]


title("4. waiting for a pattern")
bits = {"0": F(1, 2), "1": F(1, 2)}
count = 0
for n in range(1, 9):
    for w in product("01", repeat=n):
        w = "".join(w)
        assert by_rule(w, bits) == by_equations(w, bits)
        count += 1
uneven = {"0": F(1, 5), "1": F(4, 5)}
for n in range(1, 7):
    for w in product("01", repeat=n):
        w = "".join(w)
        assert by_rule(w, uneven) == by_equations(w, uneven)
        count += 1
print(f"rule and linear equations agree on {count} patterns, fair and uneven bits")
for w in ("10", "11", "101", "1010", "1000", "111", "01111110", "11111111", "10000000"):
    print(f"{w}: {by_rule(w, bits)}")
letters = {chr(65 + i): F(1, 26) for i in range(26)}
w = "ABRACADABRA"
assert by_rule(w, letters) == by_equations(w, letters) == 26**11 + 26**4 + 26
print(f"{w}: {by_rule(w, letters)}")
for p in (F(9, 10), F(1, 2), F(4, 5)):
    c = {"1": p, "0": 1 - p}
    print(f"in a row at success {float(p)}:", ", ".join(f"{k}: {float(by_equations('1'*k, c)):.2f}" for k in (3, 5, 10)))


# After a full pattern: the mean gap to the next one is 1/chance.
assert F(1, 2) * 1 + F(1, 2) * (1 + by_rule("11111111", bits)) == 256
print("mean gap between eight ones: (1 + 511)/2 = 256")


def beats(first, second):
    """Chance that the first of two patterns appears before the other, fair bits."""
    names = sorted({x[:k] for x in (first, second) for k in range(max(len(first), len(second)) + 1)}, key=lambda s: (len(s), s))
    live = [s for s in names if s not in (first, second)]
    ix = {s: i for i, s in enumerate(live)}
    rows, rhs = [], []
    for s in live:
        row = [F(0)] * len(live)
        row[ix[s]] += 1
        r = F(0)
        for c in "01":
            t = s + c
            while t not in names:
                t = t[1:]
            if t == first:
                r += F(1, 2)
            elif t != second:
                row[ix[t]] -= F(1, 2)
        rows.append(row)
        rhs.append(r)
    return solve(rows, rhs)[0]


print("11 before 10:", beats("11", "10"), " 11 before 01:", beats("11", "01"))

# ---------------------------------------------------------------- 5. wealth

def log_wealth(n, a):
    """ln of 2^n / ((n+1) C(n,a)): the wealth of watch() after n sales, a of A."""
    return n * log(2) - log(n + 1) - lgamma(n + 1) + lgamma(a + 1) + lgamma(n - a + 1)


title("5. the wealth of wealth.py")
rng = np.random.default_rng(312)
for _ in range(200):
    n = int(rng.integers(1, 400))
    s = "".join(rng.choice(["A", "B"], n))
    w, a, b = watch(s, limit=1e300)
    assert abs(log(w) - log_wealth(n, a)) < 1e-9
assert sum(F(2**12, 13 * comb(12, k)) * F(comb(12, k), 2**12) for k in range(13)) == 1
print("product of the bets = 2^n / ((n+1) C(n,a)) on 200 random runs; mean under fair coin is 1")


def least_lead(limit, upto, log_limit=None):
    """Smallest number of A sales (above n/2) at which wealth reaches limit, per n."""
    goal = log(limit)
    out = np.full(upto + 1, 10**9)
    a = 0
    for n in range(1, upto + 1):
        a = max(a, (n + 1) // 2)
        while a <= n and log_wealth(n, a) < goal - 1e-12:
            a += 1
        if a <= n:
            out[n] = a
        else:
            a = (n + 1) // 2
    return out


LIMIT = least_lead(20, 60000)
for n in (6, 7, 8, 9, 10, 100, 1000, 3139, 10000):
    if LIMIT[n] < 10**9:
        lead = 2 * LIMIT[n] - n
        print(f"n={n}: wealth 20 needs a lead of {lead}, z = {lead/sqrt(n):.3f}; approx {sqrt(2*log(20)+log(2*n/pi)):.3f}; p<0.05 needs {Z*sqrt(n):.1f}")
    else:
        print(f"n={n}: wealth can't reach 20 yet")


def watching(share, total, limit_line=LIMIT, marks=()):
    """Run the wealth test on every sale. Returns chance to have stopped by each
    n, and sums for the mean share at the stop."""
    dist = np.zeros(total + 2)
    dist[0] = 1.0
    stopped = np.zeros(total + 1)
    share_sum = lead_sum = 0.0
    lo, hi = 0, 0                       # live range of a
    for n in range(1, total + 1):
        seg = dist[lo:hi + 1]
        new = np.zeros(hi - lo + 2)
        new[:-1] += seg * (1 - share)
        new[1:] += seg * share
        hi += 1
        L = limit_line[n]
        up = max(0, hi - L + 1) if L <= n else 0
        down = max(0, (n - L) - lo + 1) if L <= n else 0
        if up:
            a = np.arange(hi - up + 1, hi + 1)
            w = new[-up:]
            stopped[n] += w.sum(); share_sum += (w * a / n).sum(); lead_sum += (w * (2*a - n)).sum()
            new = new[:-up]; hi -= up
        if down:
            a = np.arange(lo, lo + down)
            w = new[:down]
            stopped[n] += w.sum(); share_sum += (w * a / n).sum(); lead_sum += (w * (2*a - n)).sum()
            new = new[down:]; lo += down
        dist[lo:hi + 1] = new
    return np.cumsum(stopped), stopped, share_sum, lead_sum


title("6. watched after every sale until wealth 20")
figure = {}
SHARES = (0.5, 0.51, 0.525, 0.55, 0.6)
for s in SHARES:
    cap = 60000 if s != 0.6 else 5000
    cum, st, ssum, _ = watching(s, cap)
    k = np.arange(cap + 1)
    mean_capped = (1 - cum[:10000]).sum() if cap >= 10000 else (1 - cum[:-1]).sum()
    med = int(np.searchsorted(cum, 0.5)) if cum[-1] > 0.5 else None
    q80 = int(np.searchsorted(cum, 0.8)) if cum[-1] > 0.8 else None
    at = min(10000, cap)
    figure[str(s)] = {"by10000": round(float(cum[at]), 5), "median": med}
    print(f"share {s}: passed 20 by 1,000 {cum[1000]:.4f}  by 3,139 {cum[3139]:.4f}  by {at:,} {cum[at]:.4f}  by {cap:,} {cum[-1]:.5f}")
    print(f"           mean sales {(st*k).sum()/cum[-1]:.0f} (given a stop by {cap:,}), median {med}, 80% by {q80}, mean sales with an end at 10,000 {mean_capped:.0f}, mean share seen at the stop {ssum/cum[-1]:.4f}")

title("6b. where the mean of 1 is after 10,000 sales, if the pages are the same")


def spread(total, share=0.5):
    """Chance to have stopped, wealth at the stop times its chance, the same for
    those still running, and the chances of the wealths still running."""
    dist, lo, hit, held = np.array([1.0]), 0, 0.0, 0.0
    for n in range(1, total + 1):
        new = np.zeros(len(dist) + 1)
        new[:-1] += dist * (1 - share)
        new[1:] += dist * share
        a = lo + np.arange(len(new))
        out = (a >= LIMIT[n]) | (a <= n - LIMIT[n])
        if out.any():
            w = np.exp([log_wealth(n, int(k)) for k in a[out]])
            hit += new[out].sum()
            held += (new[out] * w).sum()
            keep = np.flatnonzero(~out)
            lo += keep[0]
            new = new[keep[0]:keep[-1] + 1]
        dist = new
    w = np.exp([log_wealth(total, lo + k) for k in range(len(dist))])
    return hit, held, dist, w


hit, held, dist, w = spread(10000)
order = np.argsort(w)
middle = w[order][np.searchsorted(np.cumsum(dist[order]), 0.5)]
assert abs(held + (dist * w).sum() - 1) < 1e-9
print(f"{hit:.4f} have stopped, with {held/hit:.1f} on average, which is {held:.3f} of the mean; the others hold {(dist*w).sum():.3f} of it")
print(f"half of all experiments hold less than {middle:.4f} = 1/{1/middle:.0f}")


def dips(share, floor, total):
    """Chance that the wealth is below floor at some sale before it reaches 20."""
    dist, lo, seen = np.array([1.0]), 0, 0.0
    for n in range(1, total + 1):
        new = np.zeros(len(dist) + 1)
        new[:-1] += dist * (1 - share)
        new[1:] += dist * share
        a = lo + np.arange(len(new))
        up = (a >= LIMIT[n]) | (a <= n - LIMIT[n])
        low = np.array([log_wealth(n, int(k)) < log(floor) for k in a])
        seen += new[low].sum()
        new[up | low] = 0
        keep = np.flatnonzero(new)
        if not len(keep):
            break
        lo += keep[0]
        dist = new[keep[0]:keep[-1] + 1]
    return seen


for s in (0.525, 0.55, 0.6):
    print(f"share {s}: wealth falls below 1/10 before it reaches 20 (within 3,000 sales) with chance {dips(s, 0.1, 3000):.4f}")

title("6c. every buyer orders `times` times and each order is counted as a sale, pages the same")


def repeated(times, total):
    """Exact chance that wealth reaches 20 by `total` orders."""
    dist, lo, hit = np.array([1.0]), 0, 0.0
    for n in range(times, total + 1, times):
        a = lo + np.arange(len(dist))
        new = np.zeros(len(dist) + times)
        for won in (0, 1):
            alive = dist / 2
            for k in range(1, times + 1):
                m, b = n - times + k, a + won * k
                out = (b >= LIMIT[m]) | (b <= m - LIMIT[m])
                hit += alive[out].sum()
                alive = np.where(out, 0, alive)
            new[won * times:won * times + len(dist)] += alive
        keep = np.flatnonzero(new)
        lo += keep[0]
        dist = new[keep[0]:keep[-1] + 1]
    return hit


for t in (1, 2, 3):
    print(f"{t} orders each: wealth reaches 20 within 10,000 orders with chance {repeated(t, 9999 if t == 3 else 10000):.4f}")

title("7. a test with a fixed number of sales, and what a share means")
for s in (0.505, 0.525, 0.55, 0.6):
    print(f"share {s}: A sells {s/(1-s):.4f} times as often as B; single test with 80% power needs {ceil(((Z + norm.ppf(0.8)) / (2*s - 1)) ** 2):,} sales")
print(f"A sells 1.02 times as often: share {1.02/2.02:.4f}")
approx = ceil(((Z + norm.ppf(0.8)) / 0.05) ** 2)
print("rule of thumb", approx)


def power(n, s):
    a = np.arange(n + 1)
    out = np.abs(2 * a - n) >= Z * sqrt(n)
    return binom.pmf(a, n, s)[out].sum()


FIX = 4630    # finds 52.5% as often as wealth 20 with an end at 10,000
print(f"by {FIX} sales the wealth has reached 20 at share 0.525 with chance {watching(0.525, FIX)[0][-1]:.4f}")
for s in SHARES:
    print(f"{FIX} sales, share {s}: finds a difference with chance {power(FIX, s):.4f}")
for m in (3200, 3300, 3400):
    print(m, f"{power(m, 0.525):.4f}")
for s in (0.5, 0.525, 0.55):
    p, _ = peeking(10000, 100, None, s)
    print(f"peeking every 100 to 10,000 at share {s}: {p:.4f}")


def kl(p):
    return p * log(2 * p) + (1 - p) * log(2 * (1 - p))


title("8. wealth that bets on one share all the time, and Wald's test")
for s in (0.51, 0.525, 0.55, 0.6):
    print(f"share {s}: grows by D = {kl(s):.6f} a sale on average, ln 20 / D = {log(20)/kl(s):.0f} sales")


def wald(s, truth, alpha, beta, cap=60000):
    """Likelihood ratio of s against 1/2, stopped at (1-beta)/alpha or beta/(1-alpha)."""
    up, down = log((1 - beta) / alpha), log(beta / (1 - alpha))
    x, y = log(2 * s), log(2 * (1 - s))
    dist = np.array([1.0]); lo = 0
    hi_p = lo_p = mean = 0.0
    for n in range(1, cap):
        new = np.zeros(len(dist) + 1)
        new[:-1] += dist * (1 - truth)
        new[1:] += dist * truth
        a = lo + np.arange(len(new))
        v = a * x + (n - a) * y
        u, d = v >= up, v <= down
        hi_p += new[u].sum(); lo_p += new[d].sum(); mean += n * (new[u].sum() + new[d].sum())
        keep = np.flatnonzero(~(u | d))
        if not len(keep) or new[keep].sum() < 1e-12:
            break
        lo += keep[0]
        dist = new[keep[0]:keep[-1] + 1]
    return hi_p, lo_p, mean


for truth in (0.5, 0.5125, 0.525, 0.55):
    h, l, m = wald(0.525, truth, 0.05, 0.2)
    print(f"Wald, 0.525 against 0.5, alpha 5% (one side), beta 20%, truth {truth}: says 0.525 {h:.4f}, says 0.5 {l:.4f}, mean sales {m:.0f}")


def one_sided_n(s, alpha, beta):
    return ((norm.ppf(1 - alpha) + norm.ppf(1 - beta)) / (2 * s - 1)) ** 2


print("fixed one-sided test for the same errors:", ceil(one_sided_n(0.525, 0.05, 0.2)))

title("9. intervals after 5,250 of 10,000")
n, a = 10000, 5250


def wealth_against(p0, n, a):
    return exp(-log(n + 1) - lgamma(n + 1) + lgamma(a + 1) + lgamma(n - a + 1) - a * log(p0) - (n - a) * log(1 - p0))


grid = np.linspace(0.48, 0.57, 90001)
ok = [p for p in grid if wealth_against(p, n, a) < 20]
print(f"never excluded by wealth 20: {ok[0]:.4f} to {ok[-1]:.4f}")
half = Z * sqrt(0.525 * 0.475 / n)
print(f"ordinary 95% interval: {0.525-half:.4f} to {0.525+half:.4f}; ratio of widths {(ok[-1]-ok[0])/(2*half):.2f}")

title("10. one line for the lead, up to a last sale N")


def line(share, N, h):
    """Stop when the lead is h or -h, or at N. Chance to have reached a line by N, and mean sales."""
    dist = np.zeros(2 * h + 1)
    dist[h] = 1.0
    mean = 0.0
    for _ in range(N):
        mean += dist[1:-1].sum()
        new = np.zeros_like(dist)
        new[2:] += dist[1:-1] * share
        new[:-2] += dist[1:-1] * (1 - share)
        new[0] += dist[0]
        new[-1] += dist[-1]
        dist = new
    return dist[0] + dist[-1], mean


for N in (1000, 3140, 10000):
    print(f"N={N}, line {ceil(2.25*sqrt(N))}: identical versions, wrong with chance {line(0.5, N, ceil(2.25*sqrt(N)))[0]:.4f}")
for N in (3140, 4000, 4900, 4950, 5000):
    p, m = line(0.525, N, ceil(2.25 * sqrt(N)))
    print(f"N={N}, line {ceil(2.25*sqrt(N))}: share 0.525 found with chance {p:.4f}, mean sales {m:.0f}")

for s in (0.5, 0.55, 0.6):
    p, m = line(s, 4950, 159)
    print(f"N=4950, line 159: share {s} found with chance {p:.4f}, mean sales {m:.0f}")

title("11. small ones used in the text")
print(f"chance that a normal value is above 2.06: {norm.sf(2.06):.4f}")
print(f"chance that a normal value is above 2.25: {norm.sf(2.25):.4f}")
print(f"4 times the chance that a normal value is above 2.25: {4*norm.sf(2.25):.4f}")
for s in (0.525, 0.55, 0.6):
    # betting on the true share all the time: mean time to wealth 20
    h, l, m = wald(s, s, 0.05, 1e-30)
    print(f"share {s} known: mean sales to wealth 20 {m:.0f}")
# The wealth test names the wrong page at 0.525
wrong = 0.0
dist, lo = np.array([1.0]), 0
for n in range(1, 10001):
    new = np.zeros(len(dist) + 1)
    new[:-1] += dist * 0.475
    new[1:] += dist * 0.525
    a = lo + np.arange(len(new))
    wrong += new[a <= n - LIMIT[n]].sum()
    keep = np.flatnonzero((a < LIMIT[n]) & (a > n - LIMIT[n]))
    lo += keep[0]
    dist = new[keep[0]:keep[-1] + 1]
print(f"share 0.525: wealth 20 is reached with B ahead with chance {wrong:.4f}")
json.dump({"peek": {str(k): round(v, 5) for k, v in peek.items()}, "watch": figure,
           "patterns": {w: int(by_equations(w, bits)) for w in ("0", "10", "11", "101", "1010", "1000", "0110", "01111110", "111111111111", "010101010101")}}, open(os.path.join(HERE, "figure.json"), "w"), indent=1)
