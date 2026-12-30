"""How long the toy server's look at its accounts takes, with no network and no
hash around it: a name that is there against one that isn't. Prints JSON."""

import json
import statistics
import tempfile
import time

import server
from record import NAMES

server.ROUNDS = 1
with tempfile.TemporaryDirectory() as folder:
    server.open_store(folder, NAMES[:20])
    runs = []
    for _ in range(5):
        both = []
        for group in (NAMES[:20], NAMES[20:]):
            took = []
            for _ in range(1000):
                for name in group:
                    began = time.perf_counter_ns()
                    server.find(name)
                    took.append(time.perf_counter_ns() - began)
            both.append(statistics.median(took) / 1000)
        runs.append(both)
print(json.dumps({"us_name_found_and_not_found": runs}))
