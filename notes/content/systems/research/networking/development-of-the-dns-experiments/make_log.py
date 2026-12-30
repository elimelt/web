"""Two days of name lookups at one made-up site, for the note's first figure.

240 lookups: 228 of names under twelve domains that exist, 12 of four names
that don't. Times are minutes from midnight. Lookups of one name are at least
eight minutes apart, and none falls within ten minutes of the moment an entry
kept for an hour or a day would run out, so that a real resolver on a coarse
clock has to agree with the figure (replay.py).

  python3 make_log.py > log.json
"""
import json
import random

GOOD = {
    "mit.edu": 40, "stanford.edu": 34, "isi.edu": 26, "cmu.edu": 22,
    "dec.com": 20, "xerox.com": 18, "utexas.edu": 16, "bbn.com": 14,
    "sri.com": 12, "hp.com": 10, "sun.com": 9, "symbolics.com": 7,
}
# (day, hour, minute): programs that ask for the same wrong name again
BAD = {
    "decvax": [(0, 9, 10), (0, 9, 35), (0, 11, 20), (0, 15, 0), (1, 8, 50), (1, 14, 10)],
    "ihnp4": [(0, 13, 5), (0, 13, 30), (0, 16, 45)],
    "mit-multics": [(1, 9, 15), (1, 9, 45)],
    "stnaford.edu": [(1, 15, 40)],
}
KEEP = [60, 1440]
MARGIN = 10
APART = 8


def clear(times):
    """Are the lookups apart, and well away from the end of an entry?"""
    if any(b - a < APART for a, b in zip(times, times[1:])):
        return False
    for keep in KEEP:
        until = None
        for t in times:
            if until is not None and abs(t - until) < MARGIN:
                return False
            if until is None or t >= until:
                until = t + keep
    return True


def day_time(rng):
    """Mostly working hours, with a little mail at night."""
    while True:
        h = rng.gauss(13.5, 3) if rng.random() < 0.9 else rng.uniform(0, 24)
        if 0 <= h < 24:
            return rng.randrange(2) * 1440 + int(h * 60)


def main():
    rng = random.Random(1988)
    rows = []
    for name, n in GOOD.items():
        times = []
        while len(times) < n:
            t = day_time(rng)
            if clear(sorted(times + [t])):
                times.append(t)
        rows.append({"name": name, "exists": True, "at": sorted(times)})
    for name, whens in BAD.items():
        times = [d * 1440 + h * 60 + m for d, h, m in whens]
        assert clear(times), name
        rows.append({"name": name, "exists": False, "at": times})
    print("[\n" + ",\n".join(json.dumps(r) for r in rows) + "\n]")


if __name__ == "__main__":
    main()
