"""The recorded picks, the time an expert takes, and the balancer the note uses."""
import base64, json, pathlib
import numpy as np

HERE = pathlib.Path(__file__).parent
TEXTS = ["prose", "code", "shakespeare", "math"]
N = 64
BLOCK = (2, 8, 12)


# An expert as large as DeepSeek-V3's on an H100, at peak rates: 3 matrices of 7,168 x 2,048 numbers,
# one byte each, 3.35 TB/s of memory, 1,979 TFLOP/s in 8 bits, two operations per weight and token.
WEIGHTS = 3 * 7168 * 2048
READ = WEIGHTS / 3.35e12 * 1e6             # microseconds, once per batch
TOKEN = 2 * WEIGHTS / 1979e12 * 1e6        # microseconds, for every token
EVEN = READ / TOKEN                        # tokens at which the two are equal
PICKS = json.loads((HERE / "picks.json").read_text())


def halves(block, form="gapped"):
    """Tokens per expert in the first 16 and in the last 16 windows of every text.
    The halves come from different files, except for Shakespeare, which is one file."""
    a, z = {}, {}
    for t in TEXTS:
        v = np.frombuffer(base64.b64decode(PICKS[form][t][str(block)]), np.uint8)
        h = PICKS["first half"][form][t]
        a[t], z[t] = (np.bincount(x, minlength=N) for x in (v[:h], v[h:]))
    return a, z


def time(tokens):
    """Microseconds for an expert with that many tokens. It reads its weights and does its
    arithmetic at once, so the longer one counts. An expert nobody picked isn't read."""
    return np.where(tokens > 0, np.maximum(READ, TOKEN * tokens), 0)


def times(load, seats, tokens):
    """Microseconds per GPU when a batch of that many tokens picks in proportion to load."""
    t = time(load / load.sum() * tokens)
    return np.array([sum(t[e] for e in s) for s in seats])


def replicate(load, slots):
    """Copies per expert: each further slot goes to the expert with the most tokens per copy."""
    copies = np.ones(len(load), int)
    for _ in range(slots - len(load)):
        copies[np.argmax(load / copies)] += 1
    return copies


def seat(load, gpus, slots=None):
    """DeepSeek's published rule (github.com/deepseek-ai/eplb): heaviest first, each
    onto the lightest GPU that has a slot left. Returns experts per GPU and copies."""
    slots = slots or len(load)
    copies = replicate(load, slots)
    items = [e for e in range(len(load)) for _ in range(copies[e])]
    items.sort(key=lambda e: -load[e] / copies[e])
    seats, total = [[] for _ in range(gpus)], np.zeros(gpus)
    for e in items:
        g = min((g for g in range(gpus) if len(seats[g]) < slots // gpus), key=lambda g: total[g])
        seats[g].append(e)
        total[g] += load[e] / copies[e]
    return seats, copies


def per_gpu(load, seats, copies):
    return np.array([sum(load[e] / copies[e] for e in s) for s in seats])


def busiest(load, seats, copies):
    """Busiest GPU's tokens over the mean GPU's."""
    x = per_gpu(load, seats, copies)
    return x.max() / x.mean()


IN_ORDER = [list(range(g * 8, g * 8 + 8)) for g in range(8)]
ONCE = np.ones(N, int)
