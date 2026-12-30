"""Times the toy server's refusals, for the note's figure.

    python3 record.py <version> <rounds> <tries for each name> [seed]

It starts server.py itself and talks to nothing else. 40 made-up names are
typed, 20 of which have accounts, always with the same wrong password. Each
round goes through all names in a new random order, so that a slow second hits
both groups alike. With seed 4, the figure's run, it writes
times-<version>.csv.gz: one row for each name, times in tenths of a microsecond,
from sending the line to having the answer. Other seeds deal the accounts to
other names and only print the summary.
"""

import gzip
import json
import os
import random
import socket
import statistics
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
NAMES = """petrel quince larkin sorrel tansie borage yarrow teasel madder fescue
walnut medlar damson bullac hyssop lovage orache purple salsif sesame plover
dunlin turnst avocet linnet siskin whinch wigeon gannet merlin osprey harrie
godwit knotte curlew garrot smewer scoter fulmar shagge""".split()


def ask(port, name, password="wrong guess"):
    with socket.create_connection(("127.0.0.1", port)) as s:
        s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        began = time.perf_counter_ns()
        s.sendall(f"{name} {password}\n".encode())
        answer = s.recv(200)
        took = time.perf_counter_ns() - began
    return answer.decode().strip(), took


def start(version, rounds, folder, names):
    with open(os.path.join(folder, "names.txt"), "w") as f:
        f.write("\n".join(names))
    p = subprocess.Popen(
        [sys.executable, os.path.join(HERE, "server.py"), version, str(rounds), folder],
        stdout=subprocess.PIPE, text=True)
    return p, int(p.stdout.readline())


def main():
    version, rounds, tries = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
    seed = int(sys.argv[4]) if len(sys.argv) > 4 else 4
    rng = random.Random(seed)
    names = NAMES[:]
    rng.shuffle(names)
    known = sorted(names[:20])
    order = known + sorted(names[20:])
    times = {n: [] for n in order}
    with tempfile.TemporaryDirectory() as folder:
        p, port = start(version, rounds, folder, known)
        try:
            for n in order:  # warm up, not recorded
                ask(port, n)
            began = time.time()
            for _ in range(tries):
                turn = order[:]
                rng.shuffle(turn)
                for n in turn:
                    answer, took = ask(port, n)
                    assert answer.startswith("no:"), answer
                    times[n].append(round(took / 100))
            seconds = time.time() - began
        finally:
            p.kill()
        with open(os.path.join(folder, "server.log")) as f:
            log = [l for l in f.read().split("\n") if l]
    if seed == 4:
        out = os.path.join(HERE, f"times-{version}.csv.gz")
        with gzip.GzipFile(out, "wb", mtime=0) as f:
            for n in order:
                f.write(f"{n},{int(n in known)},{','.join(map(str, times[n]))}\n".encode())
    pairs = {}
    for t in (1, 3, 10, 30, 100, 300, 1000):
        if t <= tries:
            mid = [statistics.median(times[n][:t]) for n in order]
            pairs[t] = sum(a > b for a in mid[:20] for b in mid[20:])
    middle = [statistics.median(x for n in g for x in times[n]) / 10 for g in (order[:20], order[20:])]
    print(json.dumps({"version": version, "rounds": rounds, "tries": tries, "seed": seed,
                      "middle_us": middle, "slower_with_account_of_400": pairs, "seconds": round(seconds, 1),
                      "log_lines": len(log), "last_log_line": log[-1]}))


if __name__ == "__main__":
    main()
