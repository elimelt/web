"""Runs `both` under dash with every list of up to three redirections from
KINDS and records what ends up in the files. Descriptors 0, 1 and 2 start as
one description of a stand-in terminal, a file opened for reading, writing and
append. `log` starts with four old bytes; `err` doesn't exist.
Usage: cc -o both both.c && python3 redirects.py > redirects.json"""
import itertools
import json
import os
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
KINDS = [
    ">log", ">>log", "2>log", "2>>log", "<log", "2<log", "1<>log", "2<>log",
    ">err", "2>err", "2>>err", "2<err", "3>log", "3>>log", "2>&1", ">&2",
    "3>&1", ">&3", "2>&3", "2>&0", "2>&-", ">&-", ">/dev/null", "2>/dev/null",
]


def read(path):
    try:
        with open(path) as f:
            return f.read()
    except FileNotFoundError:
        return None


def run(kinds):
    with tempfile.TemporaryDirectory(dir="/dev/shm") as d:
        with open(f"{d}/log", "w") as f:
            f.write("old\n")
        tty = os.open(f"{d}/tty", os.O_RDWR | os.O_APPEND | os.O_CREAT)
        done = subprocess.run(["dash", "-c", f"{HERE}/both {' '.join(kinds)}"], cwd=d, stdin=tty, stdout=tty, stderr=tty)
        os.close(tty)
        if done.returncode:
            # The shell refused a redirection and never started the program.
            return None
        return [read(f"{d}/{n}") for n in ("log", "err", "tty")]


lists = [k for n in range(4) for k in itertools.product(KINDS, repeat=n)]
with ThreadPoolExecutor(8) as pool:
    results = list(pool.map(run, lists))
outcomes = []
index = {}
runs = []
for r in results:
    key = json.dumps(r)
    if key not in index:
        index[key] = len(outcomes)
        outcomes.append(r)
    runs.append(index[key])
# runs[i] is the outcome of the i-th list, in the order of `lists`.
print(json.dumps({"kinds": KINDS, "outcomes": outcomes, "runs": runs}, separators=(",", ":")))
