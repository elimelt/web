"""Fixture for test/shuffle-skew.test.mjs: the co-occurrence job written again
in Python (map with itertools.combinations, contiguous splits, combiner,
FNV-1a partitioning, reduce), run on the figure's goodbooks-10k window and on
random session lists.

  python3 test/shuffle-skew.gen.py > test/shuffle-skew.fixture.json
"""
import collections, itertools, json, os, random

HERE = os.path.dirname(os.path.abspath(__file__))
SESSIONS = os.path.join(HERE, "../../../../content/ml/recommender-systems/intro-mapreduce-spark-shuffle-skew/sessions.json")
MAP_TASKS = 4

def fnv1a(key):
    h = 0x811C9DC5
    for byte in key.encode("utf-8"):
        h ^= byte
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h

def parse(text):
    out = []
    for line in text.splitlines():
        items = list(dict.fromkeys(t for t in line.replace(",", " ").split() if t))
        if items:
            out.append(items)
    return out

def job(sessions, cap, combiner, R):
    m = max(1, min(MAP_TASKS, len(sessions)))
    loads = [collections.Counter() for _ in range(R)]
    emitted = []
    for t in range(m):
        lo, hi = (t * len(sessions)) // m, ((t + 1) * len(sessions)) // m
        local = collections.Counter()
        n = 0
        for s in sessions[lo:hi]:
            items = s[:cap] if cap else s
            for a, b in itertools.combinations(sorted(items), 2):
                local[f"{a},{b}"] += 1
                n += 1
        emitted.append(n)
        for key, c in local.items():
            loads[fnv1a(key) % R][key] += 1 if combiner else c
    return {"emitted": emitted, "loads": [sum(c.values()) for c in loads], "keys": [len(c) for c in loads],
            "hot": [max(c.values()) if c else 0 for c in loads]}

def main():
    with open(SESSIONS, encoding="utf-8") as fh:
        preset = "\n".join(json.load(fh)["sessions"])
    cases = []
    for cap, combiner, R in [(0, False, 8), (0, True, 8), (20, False, 5), (10, True, 32), (0, False, 1)]:
        cases.append({"text": "preset", "cap": cap, "combiner": combiner, "R": R, **job(parse(preset), cap, combiner, R)})
    rng = random.Random(2004)
    alphabet = [chr(c) for c in range(65, 91)] + ["ab", "Zz", "é", "naïve", "10", "9"]
    for _ in range(40):
        lines = []
        for _ in range(rng.randint(1, 30)):
            n = rng.choice([1, 2, 3, 4, 6, 12, 25])
            lines.append(" ".join(rng.choice(alphabet[: rng.randint(3, len(alphabet))]) for _ in range(n)))
        text = "\n".join(lines)
        cap = rng.choice([0, 5, 10])
        combiner = rng.random() < 0.5
        R = rng.randint(1, 32)
        cases.append({"text": text, "cap": cap, "combiner": combiner, "R": R, **job(parse(text), cap, combiner, R)})
    print(json.dumps({"generator": "test/shuffle-skew.gen.py", "cases": cases}, ensure_ascii=False))

main()
