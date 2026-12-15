"""Simulate the slicelat experiment with eevdf_sim and print latency quantiles."""
import random, sys
sys.path.insert(0, ".")
from eevdf_sim import Sim

def run(slice_us, work, seed, secs=20, hogs=2):
    rng = random.Random(seed)
    t, wakes = 300000.0, []
    while t < secs * 1e6:
        t += 10000 + rng.random() * 5000
        wakes.append(t)
    tasks = [{"kind": "hog", "nice": 0, "slice": 0} for _ in range(hogs)]
    tasks.append({"kind": "periodic", "nice": 0, "slice": slice_us, "wakes": wakes, "work": work})
    s = Sim(tasks, secs * 1e6 + 20000, tick0=rng.random() * 4000).run()
    return sorted(s.e[-1].lat)

def q(v, p): return v[min(len(v) - 1, int(len(v) * p))]

if __name__ == "__main__":
    for work in (500, 50, 2000):
        for sl in (0, 100, 500, 1000, 2100, 8000):
            if work != 500 and sl not in (0, 100): continue
            lat = []
            for seed in range(3): lat += run(sl, work, seed)
            lat.sort()
            print(f"sim work={work} slice={sl} n={len(lat)} p50={q(lat,.5):.0f} p90={q(lat,.9):.0f} p99={q(lat,.99):.0f} max={lat[-1]:.0f} frac0={sum(1 for x in lat if x < 1)/len(lat):.2f}")
