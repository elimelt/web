"""Independent allocator for the heap-fragmentation figure's test.

Generates random heaps (objects packed into 48 words, some dead) and requests,
and records what a first-fit free list, sliding compaction and semispace
copying do with them. Written separately from the figure's model.ts, word by
word over a bitmap. Run: python3 allocator.py > fixtures.json
"""
import json
import random

HEAP = 48


def free_runs(words):
    """Maximal runs of free words, as (start, length), lowest address first."""
    runs, start = [], None
    for addr, used in enumerate(words + [True]):
        if not used and start is None:
            start = addr
        elif used and start is not None:
            runs.append((start, addr - start))
            start = None
    return runs


def scenario(rng):
    objs, addr = [], 0
    while addr < HEAP:
        size = min(rng.randint(1, 6), HEAP - addr)
        objs.append({"start": addr, "size": size, "live": rng.random() < 0.65})
        addr += size
    # Sometimes leave the top of the heap unallocated.
    if rng.random() < 0.3:
        cut = rng.randint(1, len(objs))
        objs = objs[:cut]
    words = [False] * HEAP
    for o in objs:
        if o["live"]:
            for a in range(o["start"], o["start"] + o["size"]):
                words[a] = True
    request = rng.randint(1, 16)
    runs = free_runs(words)
    first_fit = next((s for s, n in runs if n >= request), None)
    # Sliding compaction: scan the heap bottom-up with a free pointer.
    free_ptr, moved_words, new_starts = 0, 0, []
    for o in objs:
        if not o["live"]:
            new_starts.append(None)
            continue
        new_starts.append(free_ptr)
        if free_ptr != o["start"]:
            moved_words += o["size"]
        free_ptr += o["size"]
    live = sum(o["size"] for o in objs if o["live"])
    return {
        "objs": [[o["start"], o["size"], int(o["live"])] for o in objs],
        "request": request,
        "holes": [list(r) for r in runs],
        "firstFit": first_fit,
        "compactStarts": new_starts,
        "compactMoved": moved_words,
        "top": free_ptr,
        "copied": live,
        "bumpFits": live + request <= HEAP,
    }


def main():
    rng = random.Random(20261222)
    print(json.dumps([scenario(rng) for _ in range(250)], separators=(",", ":")))


if __name__ == "__main__":
    main()
