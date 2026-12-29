"""Runs the two rules of slotted.py, a fixed chance and an exact count on the
channel of the note's first figure, and writes slotted.json: full traces for a
few seeds (the figure's own code must reproduce them) and averages over many.

    python3 slotted_runs.py
"""

import json
import math
import statistics
from pathlib import Path

import slotted

SLOTS, RATE, WAKE_SLOT, WAKE = 240, 0.15, 60, 30
RUNS = 4000


def mulberry32(seed):
    a = seed & 0xFFFFFFFF

    def imul(x, y):
        return (x * y) & 0xFFFFFFFF

    def rand():
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF
        t = imul(a ^ (a >> 15), a | 1)
        t ^= (t + imul(t ^ (t >> 7), t | 61)) & 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296

    return rand


def play(rule, seed, odds=8, rate=RATE, wake=WAKE, slots=SLOTS, counts=False):
    """Returns the sound of every slot (0 silence, 1 delivered, 2 collision),
    how many were waiting at its start, and how many are left."""
    arrive = mulberry32(seed)
    coming = [(arrive() < rate) + (wake if s == WAKE_SLOT else 0) for s in range(slots)]
    rand = mulberry32(seed + 1_000_003)
    slotted.random = rand
    slotted.randrange = lambda n: math.floor(rand() * n)
    shared = slotted.SharedCount()
    stations, sounds, waiting, counted = [], "", [], []
    for fresh in coming:
        stations += [slotted.Backoff() for _ in range(fresh)]
        waiting.append(len(stations))
        counted.append(shared.count)
        if rule == "backoff":
            sent = [s.sends() for s in stations]
        elif rule == "estimate":
            sent = [shared.sends() for _ in stations]
        else:
            n = odds if rule == "fixed" else len(stations)
            sent = [rand() < 1 / n for _ in stations]
        senders = sum(sent)
        sounds += str(min(senders, 2))
        shared.after_slot(senders > 1)
        if senders == 1:
            del stations[sent.index(True)]
            sent.remove(True)
        if rule == "backoff":
            for station, s in zip(stations, sent):
                station.after_slot(s)
    return (sounds, waiting, len(stations), counted) if counts else (sounds, waiting, len(stations))


def main():
    rules = ["fixed", "estimate", "backoff", "told"]
    traces = []
    for r in rules:
        for s in [144, *range(20, 29)]:  # 144 is the crowd on the page
            sounds, waiting, _ = play(r, s)
            traces.append({"rule": r, "seed": s, "sounds": sounds, "waiting": waiting})
    averages = {}
    for r in rules:
        runs = [play(r, s) for s in range(1, RUNS + 1)]
        averages[r] = {
            "left_mean": statistics.fmean(x[2] for x in runs),
            "left_median": statistics.median(x[2] for x in runs),
            "delivered_mean": statistics.fmean(x[0].count("1") for x in runs),
        }
    twenty = statistics.fmean(play("fixed", s, odds=20)[2] for s in range(1, RUNS + 1))
    # How far the shared count is from the crowd, averaged over the runs.
    seen = [play("estimate", s, counts=True) for s in range(1, RUNS + 1)]
    track = {str(t): [statistics.fmean(x[1][t] for x in seen), statistics.fmean(x[3][t] for x in seen)] for t in (70, 85, 100, 120, 140, 180, 220)}
    never = sum(play("fixed", s)[2] >= WAKE for s in range(1, RUNS + 1)) / RUNS
    # One in twenty clears thirty stations. Does it clear eighty?
    eighty = sum(play("fixed", s, odds=20, wake=80)[2] >= 80 for s in range(1, 1001)) / 1000
    out = {"runs": RUNS, "averages": averages, "one_in_20_left_mean": twenty, "waiting_and_count_at_slot": track, "fixed_never_recovers": never, "one_in_20_crowd_of_80_never_recovers": eighty, "traces": traces}
    Path(__file__).with_name("slotted.json").write_text(json.dumps(out) + "\n")
    print(json.dumps({"twenty": twenty, "track": track, "averages": averages, "never": never, "eighty": eighty}, indent=1))


if __name__ == "__main__":
    main()
