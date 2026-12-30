"""Work out every number of the note from the saved tables. No network needed.

    python3 summary.py > summary.txt     (also writes counts.json for the figure)
"""

import csv, json, math, pathlib
from datetime import date
from statistics import median

HERE = pathlib.Path(__file__).parent
rows = list(csv.DictReader(open(HERE / "published.csv")))
facts = json.loads((HERE / "before.json").read_text())
drawn = [r for r in rows if r["drawn"] == "1"]
exploited = [r for r in rows if r["listed"]]
YEAR = facts["published_2026"]


def counts(some):
    """[automatable][full control] -> 21 numbers: no score, then half points from 0 to 9.5 and up."""
    table = {}
    for r in some:
        key = ("a" if r["automatable"] == "yes" else "-") + ("t" if r["impact"] == "total" else "-")
        slot = 1 + min(19, int(float(r["score"]) * 2)) if r["score"] else 0
        table.setdefault(key, [0] * 21)[slot] += 1
    return dict(sorted(table.items()))


def rule(name, test):
    d, e = sum(map(test, drawn)), sum(map(test, exploited))
    p = d / len(drawn)
    fixes = p * YEAR
    print(f"{name:32} {p:6.1%} +-{1.96 * math.sqrt(p * (1 - p) / len(drawn)):.1%}  {fixes:9,.0f} fixes  {e:3} of {len(exploited)} = {e / len(exploited):.0%}  1 in {fixes / e:.0f}")


score = lambda r: float(r["score"] or -1)
auto = lambda r: r["automatable"] == "yes"
total = lambda r: r["impact"] == "total"

(HERE / "counts.json").write_text(json.dumps({"published": YEAR, "drawn": counts(drawn), "exploited": counts(exploited)}) + "\n")
print(f"Published from 1 January to 29 December 2026: {YEAR:,}, one every {363 * 24 * 60 / YEAR:.1f} minutes")
print(f"Added to the list in 2026: {facts['added_2026']}, of the year's own: {len(exploited)}, in the random thousand: {sum(bool(r['listed']) for r in drawn)}")
print(f"No score in the record: {sum(not r['score'] for r in drawn)} of the thousand; no answers from CISA: {sum(not r['automatable'] for r in drawn)}, {sum(not r['automatable'] and r['published'] >= '2026-09-01' for r in drawn)} of these published since September")
print("\nRule                              of the thousand, for the year, exploited ones caught")
for cut in (7, 8, 9, 9.5, 10):
    rule(f"score {cut} and up", lambda r: score(r) >= cut)
rule("automatable", auto)
rule("full control", total)
rule("automatable and full control", lambda r: auto(r) and total(r))
rule("both, and score 9 and up", lambda r: auto(r) and total(r) and score(r) >= 9)

lag = sorted((date.fromisoformat(r["listed"]) - date.fromisoformat(r["published"])).days for r in csv.DictReader(open(HERE / "listed.csv")) if r["published"])
print(f"\nDays from publication to the list, {len(lag)} entries of 2026: median {median(lag)}")
print("  " + ", ".join(f"within {d}: {sum(x <= d for x in lag)} ({sum(x <= d for x in lag) / len(lag):.0%})" for d in (0, 1, 3, 7, 14, 30, 365)))
print(f"  after more than a year: {sum(x > 365 for x in lag)}; the oldest was published on {min(r['published'] for r in csv.DictReader(open(HERE / 'listed.csv')) if r['published'])}")
due = [(date.fromisoformat(r["due"]) - date.fromisoformat(r["listed"])).days for r in csv.DictReader(open(HERE / "listed.csv")) if r["listed"] >= "2026-06-10"]
print("  time CISA gave since 10 June:", {d: due.count(d) for d in sorted(set(due))})

unlisted = facts["scored_1_july"] - facts["listed_by_1_july"]
print(f"\nEPSS of 1 July against the list from 2 July to 29 December: {facts['listed_later']} entries, {facts['listed_later_and_scored_1_july']} of them already scored on 1 July")
for bar, b in facts["bars"].items():
    print(f"  {float(bar):4.0%} and up: {b['over_the_bar']:7,} = {b['over_the_bar'] / unlisted:.1%} of those not listed yet, holding {b['of_them_listed_later']} of {facts['listed_later_and_scored_1_july']} = {b['of_them_listed_later'] / facts['listed_later_and_scored_1_july']:.0%}")
