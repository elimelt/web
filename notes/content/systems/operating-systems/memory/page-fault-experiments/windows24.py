"""How unusual is the stretch in the eviction game? LRU and OPT with three frames
on every 400th stretch of 24 references in the recorded bzip2 window.

python3 windows24.py > windows24_results.json
"""
import gzip, json, random, statistics, struct
from refsim import lru, opt

raw = gzip.open("traces/bzip2.u16.gz").read()
refs = struct.unpack(f"<{len(raw) // 2}H", raw)
pairs = [(lru(refs[i:i + 24], 3), opt(refs[i:i + 24], 3)) for i in range(0, len(refs) - 24, 400)]


def at_random(r, frames, rng):
    held, faults = [], 0
    for p in r:
        if p in held: continue
        faults += 1
        if len(held) == frames: held.pop(rng.randrange(frames))
        held.append(p)
    return faults


game = refs[310787:310787 + 24]
tries = [at_random(game, 3, random.Random(s)) for s in range(20000)]
print(json.dumps({
    "stretches": len(pairs),
    "lru_mean": round(statistics.mean(a for a, _ in pairs), 2),
    "opt_mean": round(statistics.mean(b for _, b in pairs), 2),
    "share_lru_5_or_more_worse": round(sum(a - b >= 5 for a, b in pairs) / len(pairs), 4),
    "game": {"lru": lru(game, 3), "opt": opt(game, 3), "random_mean": round(statistics.mean(tries), 2),
             "random_beats_lru": round(sum(t < lru(game, 3) for t in tries) / len(tries), 3)},
}))
