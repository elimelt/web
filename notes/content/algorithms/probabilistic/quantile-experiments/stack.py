"""Data of the drawing of KLL's stack, from stream.u16.gz.  python3 stack.py > data.json

Runs the KLL of two_sketches.py over all the timings. For each level, bottom
first: its room, how often it was halved, and the values it holds at the end.
"""
import gzip
import json
import os
import random
import sys
from collections import Counter

from two_sketches import KLL

HERE = os.path.dirname(os.path.abspath(__file__))
raw = gzip.open(os.path.join(HERE, "stream.u16.gz")).read()
random.seed(0)
sketch, halved = KLL(), Counter()
for i in range(0, len(raw), 2):
    before = [len(level) for level in sketch.levels]
    before[0] += 1
    sketch.add(raw[i] | raw[i + 1] << 8)
    for h, size in enumerate(before):  # a halving is the only way for a level to shrink
        halved[h] += len(sketch.levels[h]) < size
json.dump({"read": len(raw) // 2, "levels": [
    {"room": room, "halved": halved[h], "values": sorted(level)}
    for h, (room, level) in enumerate(zip(sketch.rooms(), sketch.levels))]}, sys.stdout, separators=(",", ":"))
