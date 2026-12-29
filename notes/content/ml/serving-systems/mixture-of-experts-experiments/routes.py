"""The recorded routes, and the balancer the note uses."""
import base64, json, pathlib
import numpy as np

HERE = pathlib.Path(__file__).parent
TEXTS = ["prose", "code", "shakespeare", "math"]
N = 64
BLOCK = {2: 1, 8: 7, 12: 11}  # block number in the text: layer number in the file


def routes(block):
    """Expert chosen by each of 8,192 tokens of every text, in the order read."""
    d = json.loads((HERE.parent / "mixture-of-experts" / f"router-e64-layer{BLOCK[block]}.json").read_text())
    return {t: np.frombuffer(base64.b64decode(d["domains"][t]), np.uint8) for t in TEXTS}


def halves(block):
    """Tokens per expert in the first and in the second half of every text.
    The halves come from different files, except for Shakespeare, which is one file."""
    r = routes(block)
    c = lambda v: np.bincount(v, minlength=N)
    return {t: c(v[:4096]) for t, v in r.items()}, {t: c(v[4096:]) for t, v in r.items()}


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
