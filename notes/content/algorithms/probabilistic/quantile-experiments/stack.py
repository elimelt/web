"""Data of the drawing of KLL's stack, from stream.u16.gz.  python3 stack.py > stack.json

Runs the KLL of two_sketches.py over the timings and keeps the moment at which
it held the most values: for each level, bottom first, its room and its values.
"""
import copy
import gzip
import json
import os
import random
import sys

from two_sketches import KLL

HERE = os.path.dirname(os.path.abspath(__file__))
raw = gzip.open(os.path.join(HERE, "stream.u16.gz")).read()
random.seed(0)
sketch, most, best = KLL(), 0, None
for i in range(0, len(raw), 2):
    sketch.add(raw[i] | raw[i + 1] << 8)
    held = sum(map(len, sketch.levels))
    if held > most:
        most, best = held, (i // 2 + 1, copy.deepcopy(sketch))
read, sketch = best
json.dump({"read": read, "levels": [{"room": sketch.room(h), "values": sorted(level)} for h, level in enumerate(sketch.levels)]},
          sys.stdout, separators=(",", ":"))
