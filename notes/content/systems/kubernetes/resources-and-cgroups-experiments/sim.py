"""Reference simulation of CFS bandwidth control for one burst of T threads on T CPUs.
Global pool refilled each period to min(left + quota, quota + burst); each CPU draws runtime in
slices of `slice_ms`; a CPU with no local runtime and an empty pool is throttled until the refill."""
import json, random, sys
def sim(T, W, quota, period, burst=0.0, phase=0.0, slice_ms=5.0, dt=0.01, pool0=None):
    pool = quota + burst if pool0 is None else pool0
    local = [0.0]*T; need = [W]*T; t = 0.0; nextref = period - phase; done = [None]*T
    while any(d is None for d in done):
        if t >= nextref - 1e-9:
            pool = min(pool + quota, quota + burst); nextref += period
        for i in range(T):
            if done[i] is not None: continue
            if local[i] <= 1e-12:
                g = min(slice_ms, pool); pool -= g; local[i] += g
            if local[i] > 1e-12:
                r = min(dt, local[i], need[i]); local[i] -= r; need[i] -= r
                if need[i] <= 1e-9:
                    done[i] = t + r; pool += local[i]; local[i] = 0  # idle cfs_rq returns runtime
        t += dt
    return max(done)
def fixture(path, n=150, seed=7):
    """Random configurations and phases with the wall time this simulator gives (dt = 0.02 ms),
    used by the figure's test (test/cfs-throttle.fixture.json)."""
    rng = random.Random(seed); out = []
    for _ in range(n):
        period = rng.choice([10, 20, 50, 100])
        c = dict(threads=rng.randint(1, 4), work=rng.choice([5, 10, 30, 60]),
                 quota=round(period * rng.choice([0.25, 0.5, 1, 1.5, 2, 3]), 3), period=period,
                 burst=rng.choice([0, 0, period / 2, period]), slice=5)
        phase = round(rng.random() * period, 2)
        out.append(dict(config=c, phase=phase, wall=round(sim(c["threads"], c["work"], c["quota"], c["period"], c["burst"], phase, c["slice"], dt=0.02), 4)))
    json.dump(out, open(path, "w"))

def compare():
    """Simulated vs measured quantiles for every limited configuration in cfs.jsonl."""
    rows=[json.loads(l) for l in open('cfs.jsonl')]
    seen=set()
    for r in rows:
        if r['name'] in seen or r['quota']<0: continue
        seen.add(r['name'])
        q,p,b=r['quota']/1000,r['period']/1000,r['burst']/1000
        rng=random.Random(1)
        xs=sorted(sim(r['T'],30,q,p,b,phase=rng.random()*p,dt=0.05) for _ in range(300))
        meas=sorted(x for rr in rows if rr['name']==r['name'] for x in rr['walls_ms'])
        qq=lambda a,f:a[int(f*(len(a)-1))]
        print(f"{r['name']:20s} sim p50 {qq(xs,.5):6.1f} p90 {qq(xs,.9):6.1f} max {xs[-1]:6.1f} | meas p50 {qq(meas,.5):6.1f} p90 {qq(meas,.9):6.1f} max {meas[-1]:6.1f}")

if __name__ == "__main__":
    if len(sys.argv) > 2 and sys.argv[1] == "--fixture":
        fixture(sys.argv[2])
    else:
        compare()
