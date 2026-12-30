"""Where the difference comes from: each step of the second and third version
timed on its own, inside one program, with no network. One run.

    python3 parts.py <run>

Both versions and all 40 names take turns in a random order, as in record.py,
and the hash is computed between the lookup and the note of the failure, as in
the server. Prints a line for parts.jsonl: for each step, the middle time in
microseconds for names that have an account and for names that have none.
"""

import json
import os
import random
import statistics
import sys
import tempfile
import time

import server
from record import ROUNDS, deal

TRIES = 200
run = int(sys.argv[1])
known, unknown = deal(run)
rng = random.Random(2000 + run)
server.ROUNDS = ROUNDS
steps = {}


def timed(step, name, f, *args):
    began = time.perf_counter_ns()
    value = f(*args)
    steps.setdefault(step, ([], []))[name in unknown].append(time.perf_counter_ns() - began)
    return value


with tempfile.TemporaryDirectory() as folder:
    server.open_store(folder, known)
    questions = [(v, n) for v in ("second", "third") for n in known + unknown]
    for _ in range(TRIES):
        rng.shuffle(questions)
        for version, name in questions:
            account = timed("find", name, server.find, name) or server.NOBODY
            timed("matches", name, server.matches, "wrong guess", account)
            if version == "second":
                timed("count_failure", name, server.count_failure, name)
            else:
                timed("note_failure", name, server.note_failure, name)

middle = {s: [round(statistics.median(g) / 1000, 2) for g in both] for s, both in steps.items()}
print(json.dumps({"run": run, "tries": TRIES, "us_with_account_and_without": middle}))
