"""Independent reference for the working-set-grid figure.

Computes, for random reference strings over six pages, the faults, the
resident-set size at every reference and the space-time of three policies,
written directly from their definitions:

- working set WS(T): resident after time t is every page referenced in
  (t - T, t]; a reference faults if its page was not referenced in [t - T, t);
- VMIN(T): a page stays resident from one reference to the next only if the
  next comes within T references (Prieve and Fabry 1976);
- LRU with m frames.

Writes working-set-grid.fixture.json beside this script.

    python3 working-set-grid.gen.py
"""
import json
import os
import random


def ws(refs, T):
    sizes, faults = [], 0
    for t in range(len(refs)):
        window_before = set(refs[max(0, t - T):t])
        if refs[t] not in window_before:
            faults += 1
        sizes.append(len(set(refs[max(0, t - T + 1):t + 1])))
    return dict(faults=faults, sizes=sizes)


def vmin(refs, T):
    n = len(refs)
    sizes, faults = [], 0
    for t in range(n):
        resident = set()
        for page in set(refs):
            if refs[t] == page:
                resident.add(page)
                continue
            prev = max((s for s in range(t) if refs[s] == page), default=None)
            nxt = min((u for u in range(t + 1, n) if refs[u] == page), default=None)
            if prev is not None and nxt is not None and nxt - prev <= T:
                resident.add(page)
        prev = max((s for s in range(t) if refs[s] == refs[t]), default=None)
        if prev is None or t - prev > T:
            faults += 1
        sizes.append(len(resident))
    return dict(faults=faults, sizes=sizes)


def lru(refs, m):
    frames, sizes, faults = [], [], 0
    for x in refs:
        if x in frames:
            frames.remove(x)
        else:
            faults += 1
            if len(frames) == m:
                frames.pop(0)
        frames.append(x)
        sizes.append(len(frames))
    return dict(faults=faults, sizes=sizes)


def main():
    rng = random.Random(1968)
    cases = []
    for _ in range(150):
        n = rng.randint(5, 30)
        # Phases: draw from a small locality set that changes now and then.
        refs, local = [], rng.sample(range(6), rng.randint(1, 4))
        for _ in range(n):
            if rng.random() < 0.15:
                local = rng.sample(range(6), rng.randint(1, 4))
            refs.append(rng.choice(local) if rng.random() < 0.85 else rng.randrange(6))
        T = rng.randint(1, 10)
        m = rng.randint(1, 6)
        cases.append(dict(refs="".join("abcdef"[p] for p in refs), T=T, m=m, ws=ws(refs, T), vmin=vmin(refs, T), lru=lru(refs, m)))
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "working-set-grid.fixture.json")
    with open(path, "w") as f:
        json.dump(cases, f, separators=(",", ":"))
    print("wrote", path, len(cases), "cases")


if __name__ == "__main__":
    main()
