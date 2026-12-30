"""One made-up day of 5,000 sign-ins, scored by a simple rule.

Every rate below is invented. Nothing here was measured on a real service.
Writes day.json (the drawn day) and rates.txt (exact long-run shares).
"""
import itertools
import json
import pathlib
import random

POINTS = {
    "new device": 3,
    "new country": 3,
    "unusual hour": 2,
    "wrong passwords first": 2,
    "hosting network": 2,
}


def score(signs):
    return sum(POINTS[sign] for sign in signs)


def alerts(sign_ins, line):
    return [s for s in sign_ins if score(s["signs"]) >= line]


def once_per_cause(signs):
    """Ignore an unusual hour that a new country explains."""
    if "new country" in signs:
        signs = [s for s in signs if s != "unusual hour"]
    return score(signs)


# Why an ordinary sign-in happens: share of all, then the chance of each sign.
ORDINARY = {
    "nothing special": (0.950, [0.003, 0.0005, 0.02, 0.01, 0.01]),
    "a new phone or laptop": (0.015, [1.0, 0.0, 0.05, 0.30, 0.01]),
    "a trip": (0.010, [0.15, 1.0, 0.60, 0.05, 0.30]),
    "working late": (0.015, [0.003, 0.0, 1.0, 0.02, 0.01]),
    "a forgotten password": (0.010, [0.05, 0.0, 0.05, 1.0, 0.01]),
}
INTRUDER = [0.95, 0.60, 0.50, 0.30, 0.60]
TRIES_DECOY = 0.4  # how many intruders also try the decoy account
SIGNS = list(POINTS)
HERE = pathlib.Path(__file__).parent


def draw(rng, chances):
    return [s for s, p in zip(SIGNS, chances) if rng.random() < p]


# This seed was picked because its first five intruders are near the long run.
def day(seed=401):
    rng = random.Random(seed)
    causes = list(ORDINARY)
    weights = [ORDINARY[c][0] for c in causes]
    ordinary = []
    for _ in range(5000):
        cause = rng.choices(causes, weights)[0]
        ordinary.append({"cause": cause, "signs": draw(rng, ORDINARY[cause][1])})
    intruders = [
        {"signs": draw(rng, INTRUDER), "decoy": rng.random() < TRIES_DECOY}
        for _ in range(500)
    ]
    return ordinary, intruders


def law(chances):
    """Exact chance of every combination of signs."""
    for bits in itertools.product([0, 1], repeat=len(SIGNS)):
        p = 1.0
        for bit, chance in zip(bits, chances):
            p *= chance if bit else 1 - chance
        yield frozenset(s for s, b in zip(SIGNS, bits) if b), p


def exact(event):
    ordinary = sum(
        w * p for w, ch in ORDINARY.values() for signs, p in law(ch) if event(signs)
    )
    return ordinary, sum(p for signs, p in law(INTRUDER) if event(signs))


def main():
    ordinary, intruders = day()
    causes = list(ORDINARY)
    # One character a sign-in: its points in hexadecimal, then why, or the decoy.
    out = {
        "causes": causes,
        "ordinary": "".join(f"{score(s['signs']):x}" for s in ordinary),
        "why": "".join(str(causes.index(s["cause"])) for s in ordinary),
        "intruders": "".join(f"{score(s['signs']):x}" for s in intruders),
        "decoy": "".join(str(int(s["decoy"])) for s in intruders),
    }
    (HERE / "day.json").write_text(json.dumps(out, separators=(",", ":")) + "\n")

    lines = ["The drawn day: 4,995 ordinary sign-ins and 5 by intruders", ""]
    lines.append("line  false  caught  hours at 15 min")
    for line in range(1, 13):
        false = len(alerts(ordinary[:4995], line))
        true = len(alerts(intruders[:5], line))
        lines.append(f"{line:>4}  {false:>5}  {true:>6}  {(false + true) / 4:>8.2f}")
    lines += ["", "Why the ordinary ones at 5 points or more", ""]
    for cause in causes:
        flagged = alerts(ordinary[:4995], 5)
        lines.append(f"{sum(s['cause'] == cause for s in flagged):>4}  {cause}")
    lines += ["", "The hour not counted beside a new country, line at 5 points", ""]
    false, true = (
        sum(once_per_cause(s["signs"]) >= 5 for s in part)
        for part in (ordinary[:4995], intruders[:5])
    )
    o, i = exact(lambda s: once_per_cause(s) >= 5)
    lines.append(f"the day: {false} false, {true} caught")
    lines.append(f"long run: {o * 1e6:.0f} per million ordinary, {i * 100:.1f} per hundred intruders")
    trips = [
        s["signs"] for s in ordinary[:4995]
        if s["cause"] == "a trip" and once_per_cause(s["signs"]) >= 5
    ]
    hosted = sum("hosting network" in signs for signs in trips)
    lines.append(f"trips still flagged: {len(trips)}, {hosted} of them from a hosting network")
    lines += ["", "An alert only for a new device in a new country", ""]
    false, true = (
        sum({"new device", "new country"} <= set(s["signs"]) for s in part)
        for part in (ordinary[:4995], intruders[:5])
    )
    lines.append(f"the day: {false} false, {true} caught")
    lines += ["", "Long run, exact, per million ordinary and per hundred intruder sign-ins", ""]
    for line in range(1, 13):
        o, i = exact(lambda s: score(s) >= line)
        lines.append(f"{line:>4} points or more  {o * 1e6:>9.0f}  {i * 100:>6.1f}")
    lines.append("")
    for sign in SIGNS:
        o, i = exact(lambda s: sign in s)
        lines.append(f"{sign:<24}{o * 1e6:>9.0f}  {i * 100:>6.1f}")
    lines.append("")
    for a, b in itertools.combinations(SIGNS, 2):
        o, i = exact(lambda s: a in s and b in s)
        pa, ia = exact(lambda s: a in s)
        pb, ib = exact(lambda s: b in s)
        lines.append(
            f"{a + ' + ' + b:<44}{o * 1e6:>7.0f}  if unrelated {pa * pb * 1e6:>6.0f}"
            f"  intruders {i * 100:>5.1f}"
        )
    text = "\n".join(lines) + "\n"
    (HERE / "rates.txt").write_text(text)
    print(text)


if __name__ == "__main__":
    main()
