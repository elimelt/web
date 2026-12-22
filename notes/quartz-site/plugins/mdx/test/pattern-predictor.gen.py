"""Independent reference for the pattern-predictor figure.

Re-implements the three predictors (a two-bit counter per branch; gshare with
a global history of h outcomes XORed with the branch address; a per-branch
local history of h outcomes indexing that branch's own counter table) on the
loop `for (...) if (cond) ...`, whose back edge is an always-taken branch
after each `if`. Writes pattern-predictor.fixture.json: for each pattern and
history length, the mispredictions of each branch after a 4,096-iteration
warm-up and the first 32 predictions for the `if`.

    python3 pattern-predictor.gen.py
"""
import json
import math
import os
import random

IF_PC, LOOP_PC, WARMUP = 0x40, 0x4C, 4096


def sat(c, taken):
    return min(3, c + 1) if taken else max(0, c - 1)


class TwoBit:
    def __init__(self, h):
        self.c = {IF_PC: 2, LOOP_PC: 2}

    def predict(self, pc):
        return self.c[pc] >= 2

    def update(self, pc, taken):
        self.c[pc] = sat(self.c[pc], taken)


class Gshare:
    def __init__(self, h):
        self.mask = (1 << h) - 1
        self.table = [2] * (1 << h)
        self.ghr = 0

    def idx(self, pc):
        return ((pc >> 2) ^ self.ghr) & self.mask

    def predict(self, pc):
        return self.table[self.idx(pc)] >= 2

    def update(self, pc, taken):
        i = self.idx(pc)
        self.table[i] = sat(self.table[i], taken)
        self.ghr = ((self.ghr << 1) | int(taken)) & self.mask


class Local:
    def __init__(self, h):
        self.mask = (1 << h) - 1
        self.hist = {IF_PC: 0, LOOP_PC: 0}
        self.tables = {IF_PC: [2] * (1 << h), LOOP_PC: [2] * (1 << h)}

    def predict(self, pc):
        return self.tables[pc][self.hist[pc]] >= 2

    def update(self, pc, taken):
        t = self.tables[pc]
        t[self.hist[pc]] = sat(t[self.hist[pc]], taken)
        self.hist[pc] = ((self.hist[pc] << 1) | int(taken)) & self.mask


def run(cls, outs, start, h):
    p = cls(h)
    if_miss = loop_miss = 0
    first = []
    for i, x in enumerate(outs):
        guess = p.predict(IF_PC)
        if i < 32:
            first.append(int(guess))
        if i >= start and guess != x:
            if_miss += 1
        p.update(IF_PC, x)
        if i >= start and not p.predict(LOOP_PC):
            loop_miss += 1
        p.update(LOOP_PC, True)
    return dict(ifMisses=if_miss, loopMisses=loop_miss, first=first)


def main():
    rng = random.Random(4)
    patterns = ["TTTN", "TN", "TTNTN", "TTTTNNNN", "TNNTTNNN", "N", "T"]
    for _ in range(12):
        n = rng.randint(2, 9)
        patterns.append("".join(rng.choice("TN") for _ in range(n)))
    cases = []
    for pat in patterns:
        L = len(pat)
        measure = math.ceil(4096 / L) * L
        outs = [pat[i % L] == "T" for i in range(WARMUP + measure)]
        for h in range(1, 9):
            row = dict(pattern=pat, h=h, measured=measure)
            for name, cls in (("twoBit", TwoBit), ("gshare", Gshare), ("local", Local)):
                row[name] = run(cls, outs, WARMUP, h)
            cases.append(row)
    rand = "".join("T" if rng.random() < 0.5 else "N" for _ in range(WARMUP + 20000))
    rcases = []
    for h in (1, 3, 5, 8):
        outs = [c == "T" for c in rand]
        rcases.append(dict(h=h, **{name: run(cls, outs, WARMUP, h) for name, cls in (("twoBit", TwoBit), ("gshare", Gshare), ("local", Local))}))
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "pattern-predictor.fixture.json")
    with open(path, "w") as f:
        json.dump(dict(periodic=cases, random=dict(outcomes=rand, cases=rcases)), f, separators=(",", ":"))
    print("wrote", path, len(cases), "periodic cases")


if __name__ == "__main__":
    main()
