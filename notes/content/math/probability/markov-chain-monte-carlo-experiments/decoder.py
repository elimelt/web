import json
import math
from pathlib import Path

PAIRS = json.loads(Path(__file__).with_name("pairs.json").read_text())
SYMBOLS = " abcdefghijklmnopqrstuvwxyz"
LOG = {
    a + b: math.log((n + 1) / (sum(row) + 27))
    for a, row in zip(SYMBOLS, PAIRS)
    for b, n in zip(SYMBOLS, row)
}


def log_chance(text):
    steps = zip(" " + text, text + " ")
    return sum(LOG[a + b] for a, b in steps)


def read(cipher, key):
    return "".join(key.get(c, c) for c in cipher)


def walk(cipher, key, tries, rng):
    score = log_chance(read(cipher, key))
    for _ in range(tries):
        a, b = rng.choices(list(key), k=2)
        new = key | {a: key[b], b: key[a]}
        new_score = log_chance(read(cipher, new))
        ratio = math.exp(min(0, new_score - score))
        if rng.random() < ratio:
            key, score = new, new_score
        yield key, score
