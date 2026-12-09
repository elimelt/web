"""Writes the BarrierGantt figure's test fixture from sim.py, the event-driven
reference implementation.

Run from this directory:
python3 -I make_fixture.py ../../../../../quartz-site/plugins/mdx/test/barrier-gantt.fixture.json
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sim import PRESETS, QUANTA, simulate

out = []
for key, p in PRESETS.items():
    for pol in p["policies"]:
        for q in QUANTA:
            r = simulate(key, pol, q)
            out.append(dict(preset=key, policy=pol, q=q, **r))
with open(sys.argv[1], "w") as f:
    json.dump(out, f, separators=(",", ":"))
print(len(out), "cases")
