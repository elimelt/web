"""Every start under every set of changes. Writes reach.json, prints a summary."""
import json
from pathlib import Path

import company
from company import LAPTOPS, build, lets_in, reach, subsets

names = list(build())


def closure(changes):
    """The same question asked another way: nodes are machines and secrets,
    and Warshall's algorithm closes the graph. A secret is used only from the
    machine it was left on, so this can never find more than reach() does."""
    m = build(changes)
    near = {a: {a} | set(m[a].runs) for a in names}
    for a in names:
        for b in names:
            if any(lets_in(m[a], m[b], s, changes) for s in m[a].kept):
                near[a].add(b)
    for k in names:
        for a in names:
            if k in near[a]:
                near[a] |= near[k]
    return near


out, less = {}, 0
for c in subsets():
    got = {n: reach(n, c) for n in names}
    other = closure(c)
    for n in names:
        assert other[n] <= got[n]
        less += other[n] != got[n]
    out["+".join(c)] = {n: sorted(got[n], key=names.index) for n in names}
    r = {n: len(got[n]) for n in names}
    lap = [r[n] for n in LAPTOPS]
    full = [n for n in names if r[n] == 30]
    print(f"{'+'.join(c) or 'nothing':28} average {sum(r.values()) / 30:5.2f}"
          f"  laptops: mean {sum(lap) / 20:5.2f} worst {max(lap):2}"
          f"  starts that reach all 30: {len(full):2}"
          + (f" {' '.join(full)}" if len(full) < 12 else ""))
print(f"\nstarts x sets where a secret had to be carried elsewhere to be of use: {less}")
Path(__file__).with_name("reach.json").write_text(json.dumps({"names": names, "reach": {
    k: {n: "".join("1" if x in v[n] else "0" for x in names) for n in names} for k, v in out.items()}}, indent=0))

# The same pair if only the laptops refused laptops, and the administrators'
# machines still accepted connections from them.
company.REFUSE_LAPTOPS = ["laptop"]
half = {n: len(reach(n, ("refuse", "gate"))) for n in LAPTOPS}
company.REFUSE_LAPTOPS = ["laptop", "admin"]
lost = [n for n in LAPTOPS if half[n] == 30]
print(f"\nrefuse+gate, but the administrators' machines still take laptops:"
      f" worst {max(half.values())}, from {' '.join(lost)}")

# How many laptops hold a working administrator's login at a random moment, on
# average: visits per hour x hours that the login stays good (Little's law).
month = 30 * 24
for good in (month, 8):
    print(f"4 visits in 30 days, each login good for {good:3} h: {4 / month * good:.3f} laptops")
