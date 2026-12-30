"""Every set of lost parts with every set of added checks: 32 x 32 services."""
import itertools
import json
import pathlib

from service import GOALS, reach

PARTS = ("pay", "server", "db", "log", "laptop")
CHECKS = ("nights", "signed", "second", "norefund", "append")


def subsets(names):
    for n in range(len(names) + 1):
        yield from itertools.combinations(names, n)


results = {}
for parts in subsets(PARTS):
    for checks in subsets(CHECKS):
        got = reach(parts, checks)
        results[f"{'+'.join(parts)}/{'+'.join(checks)}"] = "".join(str(int(g in got)) for g in GOALS)

out = pathlib.Path(__file__).with_name("results.json")
rows = ",\n".join(f'  "{k}": "{v}"' for k, v in results.items())
out.write_text(f'{{\n  "goals": {json.dumps(GOALS)},\n{rows}\n}}\n')
print(len(results), "combinations")
for parts in ("", "pay", "server", "db", "log", "laptop"):
    for checks in ("", "+".join(CHECKS)):
        print(f"{parts or 'nothing else':14}{'all five' if checks else 'none':10}{results[f'{parts}/{checks}']}")
