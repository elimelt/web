"""Cuts tuner.json (NCCL's own estimates, see the note's experiments/tuner) down
to the AllReduce entries the map draws.

  python3 make_data.py <.../gpu-interconnects-experiments/tuner/tuner.json>
"""

import json
import os
import sys

runs = [r for r in json.load(open(sys.argv[1]))["runs"] if r["coll"] == "AllReduce"]
sizes = [s for s in map(int, runs[0]["time_us"]) if s <= 2**32]
out = {
    "sizes": sizes,
    "rows": [
        {"gpus": r["gpus"], "algo": r["algo"], "proto": r["proto"], "lat": r["lat_us"], "bw": r["bw"], "us": [r["time_us"][str(s)] for s in sizes]}
        for r in runs
    ],
}
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data.json"), "w") as f:
    json.dump(out, f, separators=(",", ":"))
