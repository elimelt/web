"""Schedules for the figure of the lock, from pi_sim.py: the medium task's
length from 1 to 12, without and with priority inheritance.

  python3 lock_cases.py > lock_cases.json
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pi_sim import simulate
SPAN = 20
out = []
for length in range(1, 13):
    tasks = [
        {"name": "bus", "offset": 2, "period": 99, "cells": ["A", ""]},
        {"name": "comms", "offset": 3, "period": 99, "cells": [""] * length},
        {"name": "weather", "offset": 0, "period": 99, "cells": ["", "A", "A", "A", ""]},
    ]
    for proto in ("none", "pip"):
        slots = simulate(tasks, proto, SPAN)["slots"]
        out.append({"length": length, "inherit": proto == "pip", "ran": [s["task"] for s in slots], "locked": [bool(s["held"]) for s in slots]})
json.dump(out, sys.stdout, separators=(",", ":"))
