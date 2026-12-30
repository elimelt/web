"""Random schedules from eevdf_sim.py for the page's model to reproduce.

  python3 gen_fixtures.py FILE
"""
import json
import random
import sys

from eevdf_sim import Sim, summary

rng = random.Random(20261229)
out = []
for k in range(80):
    tasks = []
    for i in range(rng.randint(2, 4)):
        nice = rng.choice([0, 0, 0, -5, -2, 3, 5, 10])
        sl = rng.choice([0, 0, 100, 500, 1000, 3000, 8000])
        if i == 0 or rng.random() < 0.4:
            tasks.append({"kind": "hog", "nice": nice, "slice": sl})
            continue
        per = rng.choice([3000, 7000, 12000])
        t, wakes = rng.random() * per, []
        while t < 150000:
            wakes.append(round(t, 3))
            t += per * (0.5 + rng.random())
        tasks.append({"kind": "periodic", "nice": nice, "slice": sl,
                      "wakes": wakes, "work": rng.choice([50, 300, 1500, 5000])})
    tick0 = round(rng.random() * 4000, 3)
    Sim.polls = k % 2 == 1
    s = Sim(tasks, 150000, tick0).run()
    out.append({"tasks": tasks, "horizon": 150000, "tick0": tick0,
                "polls": Sim.polls, **summary(s)})
json.dump(out, open(sys.argv[1], "w"), separators=(",", ":"))
print(len(out), "schedules")
