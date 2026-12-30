"""A simulated 7,200 RPM disk (OSTEP's Barracuda: 9 ms average seek, 105 MB/s), 4 KiB reads at random places.
Prints and writes disk_orders.json:
  rates   requests a second, mean and 99th percentile response with DEPTH requests always waiting, per rule
  first   how often the request on the nearest track isn't the first whose sector the arm can catch
  seven   mean time to serve seven waiting requests, by rule, against the best of all 5,040 orders
A request is (track, angle), both 0 to 1. The arm needs 1 + 15*sqrt(distance) ms, 9 ms on average.
No zones, track skew, read-ahead or command overhead."""
import itertools, json, math, os, random
TURN = 60000 / 7200
READ = 4096 / 105e6 * 1000

def seek(a, b): return 0.0 if a == b else 1 + 15 * math.sqrt(abs(a - b))
def wait(t, angle): return (angle - t / TURN) % 1.0 * TURN
def ready(t, arm, r): s = seek(arm, r[0]); return t + s + wait(t + s, r[1])

RULES = {
    "arrival": lambda t, arm, q: min(q, key=lambda r: r[3]),
    "nearest": lambda t, arm, q: min(q, key=lambda r: abs(r[0] - arm)),
    "sweep": lambda t, arm, q: min([r for r in q if r[0] >= arm] or q, key=lambda r: r[0]),
    "soonest": lambda t, arm, q: min(q, key=lambda r: ready(t, arm, r)),
}

def closed(rule, depth, n, warm=3000, seed=5):
    """Every finished read is replaced by a new one, so DEPTH are always waiting."""
    g = random.Random(seed); t, arm = 0.0, 0.5; took = []; start = 0
    q = [(g.random(), g.random(), 0.0, i) for i in range(depth)]
    for k in range(warm + n):
        if k == warm: start = t
        r = RULES[rule](t, arm, q); q.remove(r)
        t = ready(t, arm, r) + READ; arm = r[0]
        if k >= warm: took.append(t - r[2])
        q.append((g.random(), g.random(), t, depth + k))
    took.sort()
    return dict(per_s=round(n / (t - start) * 1000, 1), mean_ms=round(sum(took) / n, 1), p99_ms=round(took[int(.99 * n)], 1))

def batch(q, rule):
    t, arm, q = 0.0, 0.5, list(q)
    while q:
        r = RULES[rule](t, arm, q); q.remove(r); t = ready(t, arm, r) + READ; arm = r[0]
    return t
def in_order(q):
    t, arm = 0.0, 0.5
    for r in q: t = ready(t, arm, r) + READ; arm = r[0]
    return t

if __name__ == "__main__":
    out = dict(rates={}, first={}, seven={})
    for rule in RULES:
        for d in (1, 2, 4, 8, 16, 32, 64, 128, 256):
            if rule in ("nearest", "sweep") and d not in (1, 8, 64): continue
            out["rates"][f"{rule} {d}"] = closed(rule, d, 60000 if d <= 16 else 30000)
    g = random.Random(1)
    for d in (4, 8, 16):
        miss = 0
        for _ in range(100000):
            arm, t = g.random(), g.random() * TURN
            q = [(g.random(), g.random(), 0, i) for i in range(d)]
            miss += RULES["nearest"](t, arm, q) != RULES["soonest"](t, arm, q)
        out["first"][str(d)] = round(miss / 1e5, 3)
    rows = []
    for _ in range(300):
        q = [(g.random(), g.random(), 0, i) for i in range(7)]
        rows.append([batch(q, "arrival"), batch(q, "nearest"), batch(q, "soonest"), min(map(in_order, itertools.permutations(q)))])
    for i, k in enumerate(("arrival", "nearest", "soonest", "best")): out["seven"][k] = round(sum(r[i] for r in rows) / 300, 1)
    out["seven"]["nearest is best, of 300"] = sum(r[1] < r[3] + 1e-9 for r in rows)
    out["seven"]["soonest is best, of 300"] = sum(r[2] < r[3] + 1e-9 for r in rows)
    json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "disk_orders.json"), "w"), indent=1)
    print(json.dumps(out, indent=1))
