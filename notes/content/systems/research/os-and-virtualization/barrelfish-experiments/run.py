"""Compiles share_or_ask.c and runs every setting ROUNDS times, 50 ms each, in a
new random order every round. Writes one line per run to runs.csv.
Usage: python3 run.py [ROUNDS]        about 6 s a round, on a quiet 4-core machine"""
import csv
import json
import os
import random
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
LINES = [1, 2, 3, 4, 6, 8, 12, 16]
SETTINGS = [("share", c, k) for c in (1, 2, 3, 4) for k in LINES]
SETTINGS += [(way, c, k) for way in ("call", "post") for c in (2, 3, 4) for k in LINES]
SETTINGS += [("lock", 4, k) for k in LINES] + [("split", 4, 1)]

rounds = int(sys.argv[1]) if len(sys.argv) > 1 else 13
random.seed(2009)
with tempfile.TemporaryDirectory() as tmp, open(f"{HERE}/runs.csv", "w") as out:
    program = f"{tmp}/share_or_ask"
    subprocess.run(["cc", "-O2", "-pthread", "-o", program, f"{HERE}/share_or_ask.c"], check=True)
    rows = csv.writer(out, lineterminator="\n")
    rows.writerow(["round", "way", "cores", "lines", "per_update", "owner"])
    for r in range(rounds):
        for way, cores, lines in random.sample(SETTINGS, len(SETTINGS)):
            done = subprocess.run([program, way, str(cores), str(lines)], check=True, capture_output=True, text=True)
            got = json.loads(done.stdout)
            rows.writerow([r, way, cores, lines, got["per_update"], got.get("owner", "")])
