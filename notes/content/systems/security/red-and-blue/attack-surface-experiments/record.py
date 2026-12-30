"""Times the toy server's refusals, for the note's figure: one run.

    python3 record.py <run>

It starts server.py three times, once for each version, and talks to nothing
else. 40 made-up names are typed, 20 of which have accounts, always with the
same wrong password. The number of the run decides which 20.

Each round asks all three versions about all 40 names, in a new random order.
Whatever else the machine is doing then falls on every version and on both
groups of names alike.

Writes times-<run>.csv.gz, with one row for each version and name (version,
name, 1 for an account, times in tenths of a microsecond from sending the line
to having the answer), and prints a line for runs.jsonl. The note used runs 1
to 7. That number was fixed before the first of them, and all seven are kept.
"""

import gzip
import json
import os
import random
import socket
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
VERSIONS = ("first", "second", "third")
ROUNDS = 4000
TRIES = 500
LONGEST = 115  # seconds; on a busy machine a run stops after a whole round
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


def deal(run):
    """Which names have accounts in this run: 20 with, 20 without."""
    names = NAMES[:]
    random.Random(run).shuffle(names)
    return sorted(names[:20]), sorted(names[20:])


def main():
    run = int(sys.argv[1])
    tries = int(sys.argv[2]) if len(sys.argv) > 2 else TRIES
    known, unknown = deal(run)
    rng = random.Random(1000 + run)
    questions = [(v, n) for v in VERSIONS for n in known + unknown]
    times = {q: [] for q in questions}
    load = os.getloadavg()[0]
    with tempfile.TemporaryDirectory() as folder:
        servers = {}
        try:
            for v in VERSIONS:
                own = os.path.join(folder, v)
                os.mkdir(own)
                servers[v] = start(v, ROUNDS, own, known)
            for v, n in questions:  # warm up, not recorded
                ask(servers[v][1], n)
            began = time.time()
            for _ in range(tries):
                if time.time() - began > LONGEST:
                    break
                turn = questions[:]
                rng.shuffle(turn)
                for v, n in turn:
                    answer, took = ask(servers[v][1], n)
                    assert answer == "no: wrong name or password", answer
                    times[v, n].append(round(took / 100))
            seconds = time.time() - began
        finally:
            for p, _ in servers.values():
                p.kill()
        time.sleep(0.2)
        lines = {v: sum(1 for _ in open(os.path.join(folder, v, "server.log"))) for v in VERSIONS}
    with gzip.GzipFile(os.path.join(HERE, f"times-{run}.csv.gz"), "wb", mtime=0) as f:
        for v, n in questions:
            f.write(f"{v},{n},{int(n in known)},{','.join(map(str, times[v, n]))}\n".encode())
    print(json.dumps({"run": run, "tries": len(times[questions[0]]), "hash_rounds": ROUNDS, "seconds": round(seconds, 1),
                      "load_before_and_after": [round(load, 2), round(os.getloadavg()[0], 2)],
                      "log_lines_with_warm_up": lines}))


if __name__ == "__main__":
    main()
