"""python3 -I test_jobs.py: the printed jobs against direct answers."""
import collections, os, random, subprocess, sys, tempfile
from zlib import crc32
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from jobs import STOP, join_in_map, map_document, map_event, map_user, reduce_index, reduce_join, run

rng = random.Random(10)
for _ in range(200):
    users = [{"id": i, "born": rng.randrange(1950, 2010)} for i in rng.sample(range(30), 12)]
    events = [{"user": rng.randrange(30), "type": rng.choice(["view", "buy", "search"])} for _ in range(80)]
    want = sorted((u["id"], u["born"], e["type"]) for u in users for e in events if e["user"] == u["id"])
    inputs = [(map_event, events), (map_user, users)]
    assert sorted(run(inputs, reduce_join)) == want
    assert sorted(join_in_map(events, users)) == want
    # Both sides cut by the same rule: partition by partition gives the same join.
    n = rng.randrange(1, 6)
    parts = [join_in_map([e for e in events if e["user"] % n == p], [u for u in users if u["id"] % n == p]) for p in range(n)]
    assert sorted(x for part in parts for x in part) == want

docs = [{"id": i, "text": " ".join(rng.choices("the cat sat on a mat and saw Cat of Mats".split(), k=9))} for i in range(40)]
index = dict(run([(map_document, docs)], reduce_index))
for w in {w for d in docs for w in d["text"].lower().split()} - STOP:
    assert index[w] == [d["id"] for d in docs if w in d["text"].lower().split()]
assert not STOP & index.keys()

# The shell version against the plain pipeline.
with tempfile.TemporaryDirectory() as tmp:
    log, work = os.path.join(tmp, "log"), os.path.join(tmp, "work")
    os.mkdir(work)
    codes = [chr(65 + i) + chr(65 + j) + "X" for i in range(6) for j in range(5)]
    with open(log, "w") as f:
        for i in range(5000):
            print("01-01", "00:00", "UA", i, "N1", "JFK", codes[min(int(rng.expovariate(0.12)), 29)], file=f)
    env = dict(os.environ, LC_ALL="C")
    plain = subprocess.run("awk '{print $7}' " + log + " | sort | uniq -c | sort -r -n | head -n 5", shell=True, env=env, capture_output=True, text=True, check=True)
    ours = subprocess.run([os.path.join(HERE, "mapreduce.sh"), log, work], capture_output=True, text=True, check=True)
    assert ours.stdout == plain.stdout and len(ours.stdout.splitlines()) == 5, (ours, plain)
    # The unmatched flights, against a count by hand.
    planes = os.path.join(tmp, "planes.csv")
    tails = ["N" + str(rng.randrange(1, 400)) for _ in range(300)]
    flown = [("N" + str(rng.randrange(1, 400)), rng.choice(["AA", "B6", "9E", "UA", "DL", "WN"])) for _ in range(3000)]
    with open(planes, "w") as f:
        print("tailnum,year", *(t + ",2001" for t in sorted(set(tails))), sep="\n", file=f)
    with open(os.path.join(tmp, "flown"), "w") as f:
        for tail, line in flown:
            print("01-01", "00:00", line, 1, tail, "JFK", "ATL", file=f)
    out = subprocess.run([os.path.join(HERE, "unmatched.sh"), f.name, planes], capture_output=True, text=True, check=True)
    want = collections.Counter(line for tail, line in flown if tail not in set(tails))
    got = [(k, int(n)) for n, k in map(str.split, out.stdout.splitlines())]
    assert len(got) == 5 and dict(got).items() <= want.items() and [n for _, n in got] == sorted(want.values(), reverse=True)[:5], (got, want)
    # The hash table gives the same counts; it may order equal ones differently.
    table = subprocess.run([sys.executable, "-I", os.path.join(HERE, "count.py"), log], capture_output=True, text=True, check=True)
    assert [l.split()[0] for l in table.stdout.splitlines()] == [l.split()[0] for l in plain.stdout.splitlines()]
print("ok")
