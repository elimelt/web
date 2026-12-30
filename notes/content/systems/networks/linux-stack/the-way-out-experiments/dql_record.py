"""Random histories for the kernel's dynamic_queue_limits.c (./dql) and what it answered: dql.json."""
import json, random, subprocess
random.seed(6)
runs = []
for r in range(32):
    ops, queued, done = [], 0, 0
    lim = 0
    size = random.choice([60, 1514, 1514, 9014, 65226])
    slow = random.choice([1, 3, 400])
    for _ in range(80):
        room = random.random()
        for _ in range(random.randrange(0, 12)):
            n = random.choice([60, size, size, size, random.randrange(60, 65226)])
            ops.append(["q", n]); queued += n
        if random.random() < 0.5: ops.append(["t", random.randrange(1, 2 + slow)])
        if queued > done:
            n = queued - done if random.random() < 0.35 else random.randrange(1, queued - done + 1)
            ops.append(["c", n]); done += n
    out = subprocess.run(["./dql"], input="".join(f"{o} {n}\n" for o, n in ops), text=True, capture_output=True, check=True).stdout
    runs.append({"ops": " ".join(f"{o}{n}" for o, n in ops), "out": " ".join(out.split())})
json.dump(runs, open("dql.json", "w"), separators=(",", ":"))
print(len(runs), "histories")
