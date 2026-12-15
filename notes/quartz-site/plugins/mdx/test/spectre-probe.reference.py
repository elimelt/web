"""Independent majority-vote reference for the spectre-probe figure.

Reads run 1 of each mode straight from leak.c's JSON (not from data.ts) and
writes test/spectre-probe.fixture.json with, for R in 1, 2, 3, 5, 10, 100:
the guessed byte for each secret position and the number of correct guesses,
plus the per-line counts for every byte at R = 5 and R = 100.

Vote: for secret byte k, count, for each probe line v, the rounds among the
first R recorded rounds (bytes[k][0:R]) in which v read as cached. The guess
is the line with the highest count; among equal counts the lowest line value
wins. If no line read as cached in any of the R rounds, there is no guess
(null), which counts as wrong.

Run from the plugin directory: python3 test/spectre-probe.reference.py
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
RESULTS = os.path.join(HERE, "../../../../content/systems/security/speculative-execution-experiments/results")
RS = [1, 2, 3, 5, 10, 100]


def vote(rounds, r):
    counts = [0] * 256
    for hits in rounds[:r]:
        for v in set(hits):
            counts[v] += 1
    best = max(counts)
    if best == 0:
        return None, counts
    return counts.index(best), counts  # index() returns the lowest value among ties


out = {}
for mode in ["plain", "lfence", "mask"]:
    with open(os.path.join(RESULTS, mode + "_run1.json")) as f:
        d = json.load(f)
    secret = d["secret"]
    m = {"secret": secret, "byR": {}, "counts": {}}
    for r in RS:
        guesses = [vote(b, r)[0] for b in d["bytes"]]
        m["byR"][str(r)] = {"guesses": guesses, "correct": sum(g == ord(secret[k]) for k, g in enumerate(guesses))}
    for r in [5, 100]:
        m["counts"][str(r)] = [{str(v): c for v, c in enumerate(vote(b, r)[1]) if c} for b in d["bytes"]]
    out[mode] = m

with open(os.path.join(HERE, "spectre-probe.fixture.json"), "w") as f:
    json.dump(out, f, separators=(",", ":"))
for mode, m in out.items():
    print(mode, {r: v["correct"] for r, v in m["byR"].items()})
