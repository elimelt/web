"""Runs nodes.py on this note's circuits. python3 check.py > nodes.json"""
import json

from bridge import volts as bridge
from nodes import node_voltages

divider = [("in", "out", 1), ("out", "gnd", 10)]
load = [("out", "gnd", 10)]
ends = {"in": 120, "gnd": 0}

results = {
    "open": node_voltages(divider, ends),
    "closed": node_voltages(divider + load, ends),
    "bridge": bridge,
}
print(json.dumps(results, indent=1, default=float))
