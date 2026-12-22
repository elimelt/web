"""Write random scenarios and eevdf_sim.py's results for the figure's tests."""
import json, random, sys
from eevdf_sim import Sim, summary

rng = random.Random(20261211)
out = []
for k in range(60):
    tasks = []
    for i in range(rng.randint(2, 4)):
        nice = rng.choice([0, 0, 0, -5, -2, 3, 5, 10])
        sl = rng.choice([0, 0, 100, 500, 1000, 3000, 8000])
        if i == 0 or rng.random() < 0.4:
            tasks.append({"name": f"t{i}", "kind": "hog", "nice": nice, "slice": sl})
        else:
            per = rng.choice([3000, 7000, 12000])
            t, wakes = rng.random() * per, []
            while t < 150000:
                wakes.append(round(t, 3)); t += per * (0.5 + rng.random())
            tasks.append({"name": f"t{i}", "kind": "periodic", "nice": nice, "slice": sl, "wakes": wakes,
                          "work": rng.choice([50, 300, 1500, 5000])})
    tick0 = round(rng.random() * 4000, 3)
    s = Sim(tasks, 150000, tick0).run()
    out.append({"tasks": tasks, "horizon": 150000, "tick0": tick0, **summary(s)})
json.dump(out, open(sys.argv[1], "w"), separators=(",", ":"))
print(len(out), "scenarios")
