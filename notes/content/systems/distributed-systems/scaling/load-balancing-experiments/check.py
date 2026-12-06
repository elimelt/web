"""Checks the simulations against closed forms and prints the tables used in the note.

  python3 check.py sim/bins.json sim/stale.json

Balls into bins (m = n):
  d = 1: P(max <= k) ~= P(Poisson(1) <= k)^n (the Poisson approximation), and
         Gonnet's expected maximum Gamma^-1(n) - 3/2.
  d >= 2: the fluid limit ds_i/dt = s_{i-1}^d - s_i^d, s_0 = 1, at t = 1
         (Mitzenmacher 1996, Azar et al. 1999); s_i is the fraction of bins
         holding at least i balls.
Supermarket model with fresh information (T = 0), large n:
  fraction of servers with at least i jobs = rho^((d^i - 1)/(d - 1)) (d >= 2),
  rho^i (d = 1); mean response = sum_i>=1 of that / rho (Little's law).
"""
import json, math, statistics, sys

bins = json.load(open(sys.argv[1]))
stale = json.load(open(sys.argv[2]))
ok = True

def check(cond, msg):
    global ok
    print(("ok   " if cond else "FAIL ") + msg)
    ok &= cond

def pois_cdf(k, lam=1.0):
    return sum(math.exp(-lam) * lam**j / math.factorial(j) for j in range(k + 1))

def poisson_expected_max(n):
    return sum(1 - pois_cdf(k) ** n for k in range(0, 60))

def gamma_inv(n):
    lo, hi = 1.0, 50.0
    for _ in range(200):
        mid = (lo + hi) / 2
        if math.lgamma(mid) < math.log(n): lo = mid
        else: hi = mid
    return lo

def fluid(d, imax=12, steps=20000):
    s = [1.0] + [0.0] * imax
    h = 1.0 / steps
    def f(s):
        return [0.0] + [s[i - 1] ** d - s[i] ** d for i in range(1, imax + 1)]
    for _ in range(steps):  # RK4
        k1 = f(s); k2 = f([a + h / 2 * b for a, b in zip(s, k1)])
        k3 = f([a + h / 2 * b for a, b in zip(s, k2)]); k4 = f([a + h * b for a, b in zip(s, k3)])
        s = [a + h / 6 * (b + 2 * c + 2 * e + g) for a, b, c, e, g in zip(s, k1, k2, k3, k4)]
    return s

print("== balls into bins, m = n ==")
print("n, d, left: mean max (min..max over trials) | reference")
for r in bins:
    if r["M"] != r["N"]:
        continue
    n, d = r["N"], r["D"]
    lo, hi = min(r["MaxLoads"]), max(r["MaxLoads"])
    if d == 1:
        ref = poisson_expected_max(n)
        print(f"{n:>8} d=1      {r['MeanMax']:.2f} ({lo}..{hi}) | Poisson approx {ref:.2f}, Gonnet {gamma_inv(n) - 1.5:.2f}, ln n/ln ln n {math.log(n)/math.log(math.log(n)):.2f}")
        check(abs(r["MeanMax"] - ref) < 0.35, f"d=1 n={n} mean max within 0.35 of Poisson approximation")
    else:
        s = fluid(d)
        pred = max(i for i in range(len(s)) if n * s[i] >= 0.5)
        tag = "left" if r["Left"] else "    "
        print(f"{n:>8} d={d} {tag} {r['MeanMax']:.2f} ({lo}..{hi}) | fluid limit: n*s_i >= 0.5 up to i={pred}, ln ln n/ln d = {math.log(math.log(n))/math.log(d):.2f}")
        if not r["Left"]:
            check(lo >= pred - 1 and hi <= pred + 1, f"d={d} n={n} max load within 1 of the fluid-limit prediction {pred}")
            if n == 1000000:
                for i in range(1, len(r["Profile"])):
                    if s[i] * n > 50:
                        check(abs(r["Profile"][i] - s[i]) < 0.01 * s[i] + 2e-5,
                              f"  d={d} n=1e6 fraction with load >= {i}: sim {r['Profile'][i]:.6f} vs fluid {s[i]:.6f}")

print("\n== heavily loaded: n = 1000 bins ==")
for r in bins:
    if r["M"] == r["N"] and r["N"] != 1000:
        continue
    if r["N"] != 1000 or r["Left"] or r["D"] > 2:
        continue
    m, n, d = r["M"], r["N"], r["D"]
    gap = r["MeanMax"] - m / n
    ref = math.sqrt(2 * (m / n) * math.log(n)) if d == 1 else float("nan")
    print(f"m/n={m//n:>5} d={d}: max - m/n = {gap:6.2f} (spread {min(r['MaxLoads'])-m//n}..{max(r['MaxLoads'])-m//n}) | sqrt(2 (m/n) ln n) = {ref:.1f}")

print("\n== supermarket model, n = 100, mean response (service mean 1) ==")
groups = {}
for r in stale:
    groups.setdefault((r["Rho"], r["D"], r["T"]), []).append(r)

def fixed_point_response(rho, d):
    if d == 1:
        return 1 / (1 - rho)
    tot = sum(rho ** ((d**i - 1) / (d - 1)) for i in range(1, 40))
    return tot / rho

table = {}
for (rho, d, T), rs in sorted(groups.items()):
    means = [x["MeanResponse"] for x in rs]
    p99 = [x["P99Response"] for x in rs]
    m, sd = statistics.mean(means), statistics.stdev(means)
    table[(rho, d, T)] = (m, min(means), max(means), statistics.mean(p99))
    if T == 0 and d < 100:
        ref = fixed_point_response(rho, d)
        tol = 0.05 if d > 1 else 0.06
        check(abs(m - ref) / ref < tol, f"rho={rho} d={d} T=0: sim {m:.3f} vs fixed point {ref:.3f} (n=100; limit is n -> inf)")

for rho in [0.5, 0.9]:
    print(f"\nrho = {rho}: mean response (min..max over 5 seeds); p99 mean")
    print("T      " + "  ".join(f"{name:>22}" for name in ["random (d=1)", "two choices", "three choices", "shortest of all 100"]))
    for T in sorted({k[2] for k in table}):
        cells = []
        for d in [1, 2, 3, 100]:
            m, lo, hi, p = table[(rho, d, T)]
            cells.append(f"{m:6.2f} ({lo:.2f}..{hi:.2f}) {p:5.1f}")
        print(f"{T:<6} " + "  ".join(f"{c:>22}" for c in cells))

print("\nALL OK" if ok else "\nSOME CHECKS FAILED")
sys.exit(0 if ok else 1)
