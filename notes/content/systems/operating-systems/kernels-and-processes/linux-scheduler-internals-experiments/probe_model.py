"""The wakeup experiment of schedlab.c (slicelat) in the simulator, beside the
kernel's own result: the share of wakeups served at once.

  python3 probe_model.py > probe_model.txt

The kernel's numbers come from the recorded summary.json. The model improves in
two steps: the probe's constant reading of its CPU clock, then 20 us of CPU for
waking up and going back to sleep, which the probe doesn't count as work.
"""
import json
import os
import random

from eevdf_sim import Sim

HERE = os.path.dirname(os.path.abspath(__file__))


def run(slice_us, work, seed, secs=20, hogs=2):
    rng = random.Random(seed)
    t, wakes = 300000.0, []
    while t < secs * 1e6:
        t += 10000 + rng.random() * 5000
        wakes.append(t)
    tasks = [{"kind": "hog", "nice": 0, "slice": 0} for _ in range(hogs)]
    tasks.append({"kind": "periodic", "nice": 0, "slice": slice_us,
                  "wakes": wakes, "work": work})
    s = Sim(tasks, secs * 1e6 + 20000, tick0=rng.random() * 4000).run()
    cpu = sum(b - a for i, a, b in s.runs if i == hogs)
    return s.e[-1].lat, cpu / (secs * 1e6)


def at_once(slice_us, work):
    lat, shares = [], []
    for seed in range(3):
        l, c = run(slice_us, work, seed)
        lat += l
        shares.append(c)
    return 100 * sum(x < 1 for x in lat) / len(lat), 100 * sum(shares) / 3


if __name__ == "__main__":
    kernel = json.load(open(os.path.join(HERE, "summary.json")))["slicelat"]
    print("% of wakeups served at once")
    print("work slice | plain  +clock +20us | kernel | share of CPU")
    for work, sl in [(500, 100), (500, 500), (500, 1000), (500, 0), (500, 8000),
                     (50, 0), (50, 100), (2000, 0), (2000, 100)]:
        row = []
        for polls, extra in [(0, 0), (1, 0), (1, 20)]:
            Sim.polls = bool(polls)
            row.append(at_once(sl, work + extra))
        k = 100 * kernel[f"h2-s{sl}-w{work}"]["fast"]
        print(f"{work:4} {sl or 2100:5} | " + " ".join(f"{r[0]:6.1f}" for r in row)
              + f" | {k:6.1f} | {row[2][1]:.2f}")
